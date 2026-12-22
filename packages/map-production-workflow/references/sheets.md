# 制作单与身份

地块保留全局边界和版本。主体和桥各有唯一构件 ID。每栋有独立 ID、名称、分类依据、资料和部件列表。共用连桥分别引用，整图只生成一次。留意已有对象的名称和 ID，不要随布局顺序重编号。

单文件入口用 --sheets 写逐栋白模初单。需要四阶段正式制作单时，用两个完整命令包在独立目录执行：

```sh
map-data-import intake --input source.json --out intake.json
map-white-model --input source.json --intake intake.json --out analysis
```

如有生产配置，两端都传相同 --production 文件，按楼栋 ID 绑定。查看 analysis/production-review.html。每栋有地块、白模、灰模细化、灰模风格化四张卡。灰模阶段为待执行制作单。预览、平面和四图仍用完整地块。变更输入后检查版本和卡片哈希，旧意见仅供追溯。
