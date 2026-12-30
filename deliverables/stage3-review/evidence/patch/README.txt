第三阶段补丁验收证据
- stage3-files.txt      : merged-cumulative.patch 的 106 个文件清单
- stage2-files.txt      : stage2/merged-fix/merged-cumulative.patch 的 88 个文件清单
- wp06-files.txt        : stage3/wp06/wp06-cumulative.patch 的 23 个文件清单
- blob-cmp.txt          : 交付树 A（fa8d487+merged）与树 B（fa8d487+stage2-fix+wp06）逐文件 git hash-object 比对
                          SAME 104 / DIFF 2（README.md、docs/plan.md，仅测试计数行）
