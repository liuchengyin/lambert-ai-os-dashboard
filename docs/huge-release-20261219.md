# 鸿图发布补齐

本补丁以阿里云线上 csv-20261211+huge-20261218-v2 为基准。保留 WorkBuddy 的 27 个有效鸿图角色、CSV-633 至 CSV-659、303 条菜单关系，以及其余 631 个角色。

- role-menu-finder.html：内置备用数据更新为线上同一快照；版本展示改读实际 revision。
- role-menu-data.json：线上数据原样入库，无角色或菜单改动。
- huge-role-id-map.json：平台内部编号与鸿图原始 role_id 的一对一对应表。此表只做维护交接，不作为授权凭证。以后更新使用既定映射，不按排序重新生成 ID。

验证：运行 python verify.py。页面模块通过 node --check。

部署时先备份线上 role-menu-finder.html 和 role-menu-data.json；确认线上 JSON 仍与本补丁一致后，只替换 role-menu-finder.html，不覆盖云端数据，不重启服务。ID 对照存放于维护目录，不必公开。若线上 JSON 已有新增修改，应先重新生成内置快照，不能使用旧包覆盖。

发布后检查鸿图筛选、有效角色 27 个、菜单关系 303 条；阻断 role-menu-data.json 请求后备用快照仍包含鸿图。检查其他系统数据未变。出现问题恢复备份的 HTML。

本提交记录修复及验证，不代表已执行生产部署。
