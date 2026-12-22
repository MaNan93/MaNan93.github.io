---
title: Design Compiler 中的寄存器复制与扇出分析：set_register_replication 和 all_fanout
date: 2026-12-22 10:00:00 +0800
categories: [ASIC, Synthesis]
tags: [Design Compiler, Tcl, Fanout, Register Replication]
permalink: /dc-register-replication-fanout/
description: 用 all_fanout 区分直接负载、下游逻辑锥和 Reg2Reg 端点，定位高扇出节点，分析寄存器复制与扇出约束、对象保护和边界优化的冲突。
toc: true
---

一个配置寄存器控制了 1000 个目的寄存器。给它设置 `set_register_replication -max_fanout 32` 后，网表中却没有出现副本。先看一个问题：**这 1000 个负载接在哪个输出引脚上？**

```text
A    Reg_A/Q ──┬── AND_0   ── Reg_0/D
               ├── AND_1   ── Reg_1/D
               └── ...     ── Reg_999/D

B    Reg_A/Q ── U_AND ── U_OR ──┬── Reg_0/D
                                ├── Reg_1/D
                                └── ... Reg_999/D
```

假设 A 中有 1000 个独立的 AND 门，B 中所有负载共享一个 OR 门。两者都能从 Reg_A 到达 1000 个目的寄存器。A 的 Reg_A/Q 直接驱动 1000 个门，B 的 Reg_A/Q 只驱动一个门。B 中需要分担负载的是 U_OR 的输出。仅凭下游端点数量，不能预期 DC 会复制 Reg_A。

## 用 all_fanout 分清三种统计口径

以下图为例，假设所有路径有效，每个方框对应一个独立的叶级 cell，目的寄存器均为单比特触发器。

```text
                        ┌── Reg_B/D
             ┌── AND ───┤
             │          └── Reg_C/D
Reg_A/Q ─────┤
             │          ┌── Reg_D/D
             └── OR ────┤
                        │          ┌── Reg_E/D
                        └── XOR ───┤
                                   └── Reg_F/D
```

| 统计口径 | 从 Reg_A/Q 出发，排除源 cell | 数量 |
|---|---|---:|
| Direct Fanout | 第一层的 AND、OR | 2 |
| Transitive Fanout | 可达的 AND、OR、XOR 和 Reg_B 至 Reg_F | 8 |
| Transitive Fanout Endpoints | 只保留时序端点所属的 Reg_B 至 Reg_F | 5 |

这里的传递扇出指沿组合逻辑逐级可达的对象集合。DC 默认在时序端点停止，遇到触发器的 D 引脚后不会从它的 Q 引脚继续往下走。表中数量按电路图推导。

### 在 dc_shell 中查询

将 `Reg_A/Q` 换成当前设计中实际的输出引脚全名。一次选择一个源引脚，避免把多个源的扇出合并统计。

```tcl
set src [get_pins {Reg_A/Q}]
if {[sizeof_collection $src] != 1} {
    error "Expected exactly one source pin"
}
set driver [get_cells -of_objects $src]

set direct [all_fanout -from $src -flat -only_cells -levels 1]
set cone   [all_fanout -from $src -flat -only_cells]
set ends   [all_fanout -from $src -flat -only_cells -endpoints_only]

# Exclude the source cell from the downstream cell sets.
set direct [remove_from_collection $direct $driver]
set cone   [remove_from_collection $cone $driver]

foreach name {direct cone ends} {
    set objs [set $name]
    puts [format "%-8s %d" $name [sizeof_collection $objs]]
    query_objects $objs
}
```

- `-flat` 跨层次返回底层对象。默认层次模式可能遍历子模块内部的引脚，却不在结果中列出它们。
- `-levels 1` 将搜索限制到第一层 cell。去掉该选项即可沿组合逻辑继续搜索。
- `-only_cells` 按实例统计。同一实例的两个输入引脚接到同一根网上，按 cell 只算一次。要核对实际负载引脚，用 `report_net -connections [get_nets -of_objects $src]`。
- `-endpoints_only` 只保留时序端点。如果还要看顶层输出端口或区分同一个寄存器的 D、使能等引脚，去掉 `-only_cells`。

### 统计 Reg2Reg 之前先确认端点类型

```tcl
set seq [filter_collection $ends {is_sequential == true}]
puts "Sequential endpoint cells = [sizeof_collection $seq]"

set ep_pins [all_fanout -from $src -flat -endpoints_only]
query_objects $ep_pins
```

`is_sequential` 可能包含锁存器。若只关心触发器的数据输入，应按工艺库定义进一步筛选端点引脚。多条路径汇聚到同一目的 cell 时，按 cell 计数也不能反映路径条数。

DC 默认沿有效时序弧遍历。若怀疑 `set_case_analysis` 或 `set_disable_timing` 使部分分支消失，可对照查询所有组合弧下的端点。

```tcl
set all_ends [all_fanout -from $src -flat -endpoints_only -trace_arcs all]
set extra [remove_from_collection $all_ends $ep_pins]
query_objects $extra
```

`extra` 列出放宽弧限制后新增的端点。若某个端点另有有效路径可达，它不会出现在差集中。

## 根据高扇出节点选择复制方式

### 源寄存器直接驱动大量负载

在 link 后、综合前对寄存器 **cell** 设置属性。前面查询用的是输出 **pin**。

```tcl
set reg [get_cells {Reg_A}]
set_register_replication -max_fanout 32 $reg
get_attribute $reg register_replication
compile_ultra
```

命令先设置 `register_replication` 属性，复制在综合优化时执行。以手册中的 17 个直接负载为例，最大扇出设为 8 时，可分给总共 3 个寄存器，分别驱动 6、6、5 个负载。这里的 3 包含原始寄存器。

若希望直接指定总数，可以改用 `set_register_replication -num_copies 3 $reg`。实际总数受复制时可分配的扇出数限制。源寄存器只驱动一个共享门时，单纯增加 `-num_copies` 也解决不了该门输出的高扇出。

### 高扇出集中在共享组合门

对开头的电路 B，先在已映射网表中确认 U_OR 的实例名、输出负载和路径。若 Reg_A 到 U_OR 只有一条路径，可将中间逻辑和 U_OR 一起纳入复制范围。

```tcl
# Run on the mapped design. Use the actual mapped cell names.
set_register_replication -num_copies 4 [get_cells {Reg_A}] \
    -include_fanout_logic [get_cells {U_OR}]
compile_ultra -incremental
```

`-include_fanout_logic` 只接受一个目标组合 cell，可以指定多个起始寄存器。每个起始寄存器到目标 cell 都必须有唯一的路径。若存在分叉后再汇合的多条路径，不能直接套用这个例子。相反方向的 `-include_fanin_logic` 用于连同寄存器前面的逻辑一起复制。

复制共享逻辑会增加面积，也可能增加其他输入信号的负载。应比较优化前后的实际连接、时序和面积，不能仅凭副本数量判断效果。

### 手册中 Transitive Fanouts 的例子

手册第 499 页图 125 展示了相邻两级寄存器的连锁复制。

```tcl
set_register_replication -num_copies 2 regA
set_register_replication -num_copies 2 regB
```

起初 regA 只驱动 regB。DC 先复制 regB，regA 随之需要驱动两个寄存器，此时才具备拆分负载的条件。这个例子说明复制过程中直接扇出会变化，不能据此把 `-max_fanout` 当作整个逻辑锥的端点数量上限。

## set_register_replication 与其他命令冲突时，谁优先？

先确认三个问题：目标寄存器能否复制？复制时按什么目标拆分？哪些负载允许移到副本上？这三类限制可以同时存在，不能根据 Tcl 命令的书写顺序排出统一的优先级。

### 复制数量和最大扇出同时指定

假设 Reg_A 有 17 个独立的直接负载，且允许复制。以下三行是独立的对照实验，每次从同一份未设置复制属性的设计开始，只选一行执行。

```tcl
set reg [get_cells {Reg_A}]

# A
set_register_replication -max_fanout 8 $reg
# B
set_register_replication -num_copies 2 $reg
# C
set_register_replication -num_copies 2 -max_fanout 8 $reg
```

| 实验 | 生效的目标 | 按均分推算的直接负载 |
|---|---|---|
| A | 每个寄存器最多驱动 8 个负载 | 6、6、5 |
| B | 总共保留 2 个寄存器 | 9、8 |
| C | `-num_copies 2` 优先，DC 警告并忽略 `-max_fanout 8` | 9、8 |

C 中出现 9 个负载就有了解释。若真正的要求是每份最多 8 个负载，删除 `-num_copies`，保留 A。这个结论针对两个选项同时指定的情形；若多个脚本分次设置，应在全部约束读入后检查属性和日志。

### set_max_fanout 和 -max_fanout 都设置了怎么办？

```tcl
set_max_fanout 8 [current_design]
set_register_replication -max_fanout 16 [get_cells {Reg_A}]
```

决定 Reg_A 的复制策略时，显式的 `-max_fanout 16` 优先。不能直接取两个数字中较小的 8，也不能据此认为全设计的扇出规则已取消。

`set_max_fanout` 约束的是负载引脚的 `fanout_load` 之和。假设 6 个输入引脚的库属性均为 2，总负载就是 12，已经超过 8。即使 `all_fanout` 只列出 6 个直接负载 cell，设计规则仍可能违例。综合后分别用 `report_net -connections` 查看连接，用 `report_constraint -all_violators` 核对设计规则违例。

### 禁用复制与保护对象有什么区别？

```tcl
set_register_replication -replicate false [get_cells {Reg_A}]
```

`-replicate false` 明确禁止指定寄存器复制，其他复制属性不能覆盖这一禁用状态。若设置来自例外名单，先检查匹配范围，确认目标寄存器是否应当受保护。

`set_dont_touch` 的影响取决于它实际命中的对象。

| 保护对象 | 如何判断 |
|---|---|
| Reg_A 实例或其上层实例 | 保护会限制对象的修改或替换。上层保护会影响未显式设为 false 的下层 cell，需沿层次检查 |
| 共享组合逻辑所在的 net | 检查相连的已映射组合 cell 是否也受保护，尤其是使用 `-include_fanout_logic` 的路径 |
| 仅 Reg_A 时钟引脚所连的 net | Topographical 模式默认允许此类寄存器参与手动和自动复制，不能仅凭时钟网上的保护属性判定复制被禁止 |

手册没有给出寄存器实例上的 `dont_touch` 与复制选项之间的统一优先级。排查时保留原始约束，先确认保护目的，避免为复制一个寄存器而解除整个设计的保护。

### 复制成功但负载不均匀

Topographical 模式下，以下命令要求原始寄存器继续驱动 r1、r2、r3。

```tcl
set_register_replication -num_copies 3 [get_cells {Reg_A}] \
    -driven_by_original_register {r1 r2 r3}
```

这些负载的归属已经指定。核对结果时先确认它们仍连到原始寄存器，再看剩余负载如何分配。若要求保留的负载过多，理想均分就可能无法实现。

## 复制没有发生时检查什么

在读完所有约束、执行 compile 之前，先确认实例名与属性。下面以 U_A 内的 Reg_A 为例。

```tcl
set target [get_cells {U_A/Reg_A}]
if {[sizeof_collection $target] != 1} {
    error "Check the target register path"
}
foreach attr {register_replication dont_touch size_only} {
    puts "$attr = [get_attribute -quiet $target $attr]"
}
puts "parent dont_touch = [get_attribute -quiet [get_cells {U_A}] dont_touch]"
printvar *register_replication*
```

属性为空时还需核对对象类型和约束脚本。`register_replication` 的数字可能来自 `-num_copies` 或 `-max_fanout`，要结合原命令判断含义。

- **只有跨模块的负载没有被拆开**。查找 `set_boundary_optimization [get_cells U_A] false` 和 `compile_ultra -no_boundary_optimization`。关闭边界优化会阻止跨层次复制，模块内的复制仍需单独判断。
- **同一脚本只对部分寄存器有效**。核对目标是否为已重定时的逻辑、多比特寄存器，或设计是否已经完成扫描链连接。手册第 500 页将这些情况列为不执行复制的情形。仅看到 `compile_ultra -scan` 还不足以判断扫描链已经连接。


Topographical 模式还需关注三个变量，可用 `printvar *register_replication*` 查询当前设置。

| 变量 | 作用 |
|---|---|
| `compile_register_replication` | 控制时序关键寄存器的自动复制，使用 `-spg` 时默认开启。不能仅据此判断显式复制是否生效 |
| `compile_register_replication_across_hierarchy` | 默认关闭。开启后可跨层次复制，可能为子模块新增端口，需先确认接口是否允许变化 |
| `compile_register_replication_do_size_only` | 设为 false 时禁止复制带 `size_only` 属性的寄存器 |

## 回到网表验证

默认命名规则为 `%s_rep%d`，可通过 `register_replication_naming_style` 修改。以下示例假设原寄存器和副本都使用 Q 输出。

```tcl
set candidates [get_cells -hierarchical {Reg_A Reg_A_rep*}]
foreach_in_collection c $candidates {
    set q [get_pins -of_objects $c -filter {name == Q}]
    if {[sizeof_collection $q] != 1} { continue }
    puts [get_object_name $c]
    report_net -connections [get_nets -of_objects $q]
}
report_timing -max_paths 10
report_area
```

如果复制了组合逻辑，还要逐个检查复制后的共享门输出。对电路 B，即使每个 Reg_A 副本仍然只驱动一个 AND 门，只要各个 OR 门分担了原来的 1000 个负载，就达到了拆分负载的目的。

## 手册索引

- Synopsys《Synthesis Tool Commands》U-2022.12，`all_fanout`，第 94–96 页；`set_dont_touch`，第 2217–2218 页；`set_max_fanout`，第 2378–2379 页；`set_register_replication`，第 2528–2530 页。
- Synopsys《Design Compiler User Guide》U-2022.12-SP3，第 15 章 Sequential Mapping，第 497–502 页。图 124 展示共享组合逻辑复制，图 125 展示相邻寄存器的连锁复制。
