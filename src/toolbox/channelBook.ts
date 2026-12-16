// 官方渠道核验：确定性号码规则、官方核验名录（260 家银行/保险/券商/基金/支付/电商/快递/航司/出行/运营商/科技/政务与公用事业热线 + 官方主域名 + 自查入口）、
// 仿冒域名/个人邮箱检测、高危软件库、以及纯本机智能线索拆解器。界面在 ChannelCheck.vue。
// 全部规则在浏览器本机离线毫秒级完成，零幻觉、不上传银行卡号与手机号。

export type Level = '高' | '中' | '低'
export type OrgCategory = '银行与保险' | '支付与电商' | '快递物流' | '出行与航空' | '运营商与科技' | '政务与反诈'

export interface Contact {
  name: string
  category: OrgCategory
  number: string
  altNumbers?: string[]  // 同一机构公开的辅助官方号码（如 400 / 010-12308）
  aliases: string[]      // 用户可能输入的简称，用来匹配“对方自称”
  domains: string[]      // 官方根域名（用于精确比对与高仿钓鱼域名识别）
  domainHints?: string[] // 常见仿冒域名里的拼音/缩写关键词
  officialPortal: string // 官方唯一推荐核实入口
}

export const contacts: Contact[] = [
  // ==================== 银行、保险、券商与基金（95 家） ====================
  // 六大国有行 + 股份制银行 + 城商行/外资行/民营银行
  { name: '中国工商银行', category: '银行与保险', number: '95588', aliases: ['工商银行', '工行', 'icbc'], domains: ['icbc.com.cn'], domainHints: ['icbc', 'gongshang'], officialPortal: '「中国工商银行」App → 首页右上角客服，或拨打银行卡背面 95588' },
  { name: '中国建设银行', category: '银行与保险', number: '95533', aliases: ['建设银行', '建行', 'ccb'], domains: ['ccb.com'], domainHints: ['ccb', 'jianshe'], officialPortal: '「中国建设银行」App → 首页右上角客服，或拨打银行卡背面 95533' },
  { name: '中国农业银行', category: '银行与保险', number: '95599', aliases: ['农业银行', '农行', 'abchina', 'abc'], domains: ['abchina.com', 'abchina.com.cn'], domainHints: ['abchina', 'nongye'], officialPortal: '「中国农业银行」App → 首页客服，或拨打银行卡背面 95599' },
  { name: '中国银行', category: '银行与保险', number: '95566', aliases: ['中国银行', '中行', 'boc', 'bankofchina'], domains: ['boc.cn', 'bankofchina.com'], domainHints: ['boc', 'bankofchina'], officialPortal: '「中国银行」App → 我的 → 在线客服，或拨打 95566' },
  { name: '交通银行', category: '银行与保险', number: '95559', aliases: ['交通银行', '交行', 'bankcomm'], domains: ['bankcomm.com'], domainHints: ['bankcomm', 'jiaohang'], officialPortal: '「交通银行」App → 首页右上角客服，或拨打 95559' },
  { name: '中国邮政储蓄银行', category: '银行与保险', number: '95580', aliases: ['邮储银行', '邮储', '邮政储蓄', 'psbc'], domains: ['psbc.com'], domainHints: ['psbc', 'youchu'], officialPortal: '「邮储银行」App → 在线客服，或拨打 95580' },
  { name: '招商银行', category: '银行与保险', number: '95555', aliases: ['招商银行', '招行', 'cmb', 'cmbchina'], domains: ['cmbchina.com'], domainHints: ['cmb', 'cmbchina', 'zhaoshang'], officialPortal: '「招商银行」App → 首页客服，或拨打 95555' },
  { name: '浦发银行', category: '银行与保险', number: '95528', aliases: ['浦发银行', '浦发', '浦东发展银行', 'spdb'], domains: ['spdb.com.cn'], domainHints: ['spdb', 'pufa'], officialPortal: '「浦发银行」App → 在线客服，或拨打 95528' },
  { name: '民生银行', category: '银行与保险', number: '95568', aliases: ['民生银行', '中国民生银行', 'cmbc'], domains: ['cmbc.com.cn'], domainHints: ['cmbc', 'minsheng'], officialPortal: '「民生银行」App → 在线客服，或拨打 95568' },
  { name: '兴业银行', category: '银行与保险', number: '95561', aliases: ['兴业银行', '兴业', 'cib'], domains: ['cib.com.cn'], domainHints: ['cib', 'xingye'], officialPortal: '「兴业银行」App → 在线客服，或拨打 95561' },
  { name: '中信银行', category: '银行与保险', number: '95558', aliases: ['中信银行', 'citicbank'], domains: ['citicbank.com'], domainHints: ['citicbank'], officialPortal: '「中信银行」App → 在线客服，或拨打 95558' },
  { name: '光大银行', category: '银行与保险', number: '95595', aliases: ['光大银行', '光大', '中国光大银行', 'cebbank'], domains: ['cebbank.com'], domainHints: ['cebbank', 'guangda'], officialPortal: '「光大银行」App → 在线客服，或拨打 95595' },
  { name: '华夏银行', category: '银行与保险', number: '95577', aliases: ['华夏银行', 'hxb'], domains: ['hxb.com.cn'], domainHints: ['hxb', 'huaxiabank'], officialPortal: '「华夏银行」App → 在线客服，或拨打 95577' },
  { name: '平安银行 / 中国平安', category: '银行与保险', number: '95511', aliases: ['平安银行', '中国平安', '平安', 'pingan'], domains: ['pingan.com', 'bank.pingan.com'], domainHints: ['pingan'], officialPortal: '「平安口袋银行」App → 在线客服，或拨打 95511' },
  { name: '广发银行', category: '银行与保险', number: '95508', aliases: ['广发银行', '广东发展银行', '广发', 'cgb'], domains: ['cgbchina.com.cn'], domainHints: ['cgb', 'cgbchina', 'guangfa'], officialPortal: '「广发银行」或「发现精彩」App → 在线客服，或拨打 95508' },
  { name: '浙商银行', category: '银行与保险', number: '95527', aliases: ['浙商银行', 'czbank'], domains: ['czbank.com'], domainHints: ['czbank', 'zheshang'], officialPortal: '「浙商银行」App → 在线客服，或拨打 95527' },
  { name: '渤海银行', category: '银行与保险', number: '95541', aliases: ['渤海银行', 'cbhb'], domains: ['cbhb.com.cn'], domainHints: ['cbhb', 'bohaibank'], officialPortal: '「渤海银行」App → 在线客服，或拨打 95541' },
  { name: '恒丰银行', category: '银行与保险', number: '95395', aliases: ['恒丰银行', 'hfbank'], domains: ['hfbank.com.cn'], domainHints: ['hfbank', 'hengfeng'], officialPortal: '「恒丰银行」App → 在线客服，或拨打 95395' },
  { name: '北京银行', category: '银行与保险', number: '95526', aliases: ['北京银行', 'bankofbeijing'], domains: ['bankofbeijing.com.cn'], domainHints: ['bankofbeijing'], officialPortal: '「京彩生活」App → 在线客服，或拨打 95526' },
  { name: '上海银行', category: '银行与保险', number: '95594', aliases: ['上海银行', 'bosc', 'bankofshanghai'], domains: ['bosc.cn'], domainHints: ['bosc', 'bankofshanghai'], officialPortal: '「上海银行」App → 在线客服，或拨打 95594' },
  { name: '江苏银行', category: '银行与保险', number: '95319', aliases: ['江苏银行', 'jsbchina'], domains: ['jsbchina.cn'], domainHints: ['jsbchina'], officialPortal: '「江苏银行」App → 在线客服，或拨打 95319' },
  { name: '宁波银行', category: '银行与保险', number: '95574', aliases: ['宁波银行', 'nbcb'], domains: ['nbcb.com.cn'], domainHints: ['nbcb', 'ningbobank'], officialPortal: '「宁波银行」App → 在线客服，或拨打 95574' },
  { name: '南京银行', category: '银行与保险', number: '95302', aliases: ['南京银行', 'njcb'], domains: ['njcb.com.cn'], domainHints: ['njcb'], officialPortal: '「南京银行」App → 在线客服，或拨打 95302' },
  { name: '杭州银行', category: '银行与保险', number: '95398', aliases: ['杭州银行', 'hzbank'], domains: ['hzbank.com.cn'], domainHints: ['hzbank'], officialPortal: '「杭州银行」App → 在线客服，或拨打 95398' },
  { name: '成都银行', category: '银行与保险', number: '95507', aliases: ['成都银行', 'bocd'], domains: ['bocd.com.cn'], domainHints: ['bocd'], officialPortal: '「成都银行」App → 在线客服，或拨打 95507' },
  { name: '重庆银行', category: '银行与保险', number: '956023', aliases: ['重庆银行', 'cqcbank'], domains: ['cqcbank.com'], domainHints: ['cqcbank'], officialPortal: '「重庆银行」App → 在线客服，或拨打 956023' },
  { name: '天津银行', category: '银行与保险', number: '956056', aliases: ['天津银行', 'bankoftianjin'], domains: ['bankoftianjin.com'], domainHints: ['bankoftianjin'], officialPortal: '「天津银行」App → 在线客服，或拨打 956056' },
  { name: '盛京银行', category: '银行与保险', number: '95337', altNumbers: ['4006996666'], aliases: ['盛京银行', 'shengjingbank'], domains: ['shengjingbank.com.cn'], domainHints: ['shengjingbank'], officialPortal: '「盛京银行」App → 在线客服，或拨打 95337' },
  { name: '郑州银行', category: '银行与保险', number: '95097', aliases: ['郑州银行', 'zzbank'], domains: ['zzbank.cn'], domainHints: ['zzbank'], officialPortal: '「郑州银行」App → 在线客服，或拨打 95097' },
  { name: '哈尔滨银行', category: '银行与保险', number: '95537', altNumbers: ['4006095537'], aliases: ['哈尔滨银行', 'hrbb'], domains: ['hrbb.com.cn'], domainHints: ['hrbb'], officialPortal: '「哈尔滨银行」App → 在线客服，或拨打 95537' },
  { name: '徽商银行', category: '银行与保险', number: '4008896588', aliases: ['徽商银行', 'hsbank'], domains: ['hsbank.com.cn'], domainHints: ['hsbank'], officialPortal: '「徽商银行」App → 在线客服，或拨打 40088-96588' },
  { name: '长沙银行', category: '银行与保险', number: '4006796511', altNumbers: ['96511'], aliases: ['长沙银行', 'bankofchangsha'], domains: ['bankofchangsha.com'], domainHints: ['bankofchangsha'], officialPortal: '「长沙银行」App → 在线客服，或拨打 40067-96511' },
  { name: '广州银行', category: '银行与保险', number: '4008396699', altNumbers: ['96699'], aliases: ['广州银行', 'gzcb'], domains: ['gzcb.com.cn'], domainHints: ['gzcb'], officialPortal: '「广州银行」App → 在线客服，或拨打 400-83-96699' },
  { name: '微众银行', category: '银行与保险', number: '95384', aliases: ['微众银行', '微众', '微粒贷', 'webank'], domains: ['webank.com'], domainHints: ['webank', 'weizhong'], officialPortal: '「微众银行」App 或微信内微粒贷官方入口核实，绝不私下转账“注销额度”' },
  { name: '汇丰银行（中国）', category: '银行与保险', number: '95366', aliases: ['汇丰银行', '汇丰', 'hsbc'], domains: ['hsbc.com.cn', 'hsbc.com'], domainHints: ['hsbc'], officialPortal: '「汇丰中国」App → 在线客服，或拨打 95366' },
  { name: '渣打银行（中国）', category: '银行与保险', number: '956083', aliases: ['渣打银行', '渣打', 'standardchartered'], domains: ['sc.com'], domainHints: ['standardchartered'], officialPortal: '「渣打移动银行」App 或拨打 956083 核实账户' },
  { name: '东亚银行（中国）', category: '银行与保险', number: '95382', aliases: ['东亚银行', '东亚', 'hkbea'], domains: ['hkbea.com.cn', 'hkbea.com'], domainHints: ['hkbea'], officialPortal: '「东亚中国」App 或拨打 95382 核实业务' },
  { name: '恒生银行（中国）', category: '银行与保险', number: '4008308008', altNumbers: ['8008308008'], aliases: ['恒生银行', '恒生', 'hangseng'], domains: ['hangseng.com.cn', 'hangseng.com'], domainHints: ['hangseng'], officialPortal: '「恒生中国」App 或拨打 400-830-8008 核实账户' },
  { name: '苏州银行', category: '银行与保险', number: '96067', aliases: ['苏州银行', 'suzhoubank'], domains: ['suzhoubank.com'], domainHints: ['suzhoubank'], officialPortal: '「苏州银行」App → 在线客服，或拨打 96067' },
  { name: '青岛银行', category: '银行与保险', number: '96588', altNumbers: ['4006696588'], aliases: ['青岛银行', 'qdccb'], domains: ['qdccb.com'], domainHints: ['qdccb'], officialPortal: '「青岛银行」App → 在线客服，或拨打 96588 / 400-66-96588' },
  { name: '齐鲁银行', category: '银行与保险', number: '4006096588', aliases: ['齐鲁银行', 'qlbchina'], domains: ['qlbchina.com'], domainHints: ['qlbchina'], officialPortal: '「齐鲁银行」App → 在线客服，或拨打 400-60-96588' },
  { name: '厦门银行', category: '银行与保险', number: '4008588888', aliases: ['厦门银行', 'xmbank'], domains: ['xmbankonline.com'], domainHints: ['xmbank'], officialPortal: '「厦门银行」App → 在线客服，或拨打 400-858-8888' },
  { name: '厦门国际银行', category: '银行与保险', number: '956085', altNumbers: ['4001623623'], aliases: ['厦门国际银行', 'xib'], domains: ['xib.com.cn'], domainHints: ['xib'], officialPortal: '「厦门国际银行」App → 在线客服，或拨打 956085' },
  { name: '西安银行', category: '银行与保险', number: '96779', altNumbers: ['4008696779'], aliases: ['西安银行', 'xacbank'], domains: ['xacbank.com'], domainHints: ['xacbank'], officialPortal: '「西安银行」App → 在线客服，或拨打 96779 / 400-86-96779' },
  { name: '贵阳银行', category: '银行与保险', number: '4001196033', aliases: ['贵阳银行', 'bankgy'], domains: ['bankgy.cn'], domainHints: ['bankgy'], officialPortal: '「爽爽银行」App → 在线客服，或拨打 40011-96033' },
  { name: '兰州银行', category: '银行与保险', number: '4008896799', aliases: ['兰州银行', 'lzbank'], domains: ['lzbank.com'], domainHints: ['lzbank'], officialPortal: '「兰州银行」App → 在线客服，或拨打 400-88-96799' },
  { name: '大连银行', category: '银行与保险', number: '4006640099', aliases: ['大连银行', 'bankofdl'], domains: ['bankofdl.com'], domainHints: ['bankofdl'], officialPortal: '「大连银行」App → 在线客服，或拨打 400-664-0099' },
  { name: '重庆农村商业银行', category: '银行与保险', number: '95389', aliases: ['重庆农商行', '重庆农村商业银行', '渝农商行', 'cqrcb'], domains: ['cqrcb.com'], domainHints: ['cqrcb'], officialPortal: '「重庆农商行」App → 在线客服，或拨打 95389' },
  { name: '上海农商银行', category: '银行与保险', number: '962999', altNumbers: ['4006962999'], aliases: ['上海农商银行', '上海农商行', 'srcb'], domains: ['srcb.com'], domainHints: ['srcb'], officialPortal: '「上海农商银行」App → 在线客服，或拨打 962999 / 4006962999' },
  { name: '北京农商银行', category: '银行与保险', number: '96198', altNumbers: ['4006696198'], aliases: ['北京农商银行', '北京农商行', 'bjrcb'], domains: ['bjrcb.com'], domainHints: ['bjrcb'], officialPortal: '「凤凰智家」或「北京农商银行」App → 在线客服，或拨打 96198' },
  { name: '广州农商银行', category: '银行与保险', number: '95313', aliases: ['广州农商银行', '广州农商行', 'grcbank'], domains: ['grcbank.com'], domainHints: ['grcbank'], officialPortal: '「广州农商银行」App → 在线客服，或拨打 95313' },
  { name: '四川新网银行', category: '银行与保险', number: '95394', aliases: ['新网银行', '四川新网银行', '好人贷', 'xwbank'], domains: ['xwbank.com'], domainHints: ['xwbank'], officialPortal: '「新网银行」App 或官方公众号核实，切勿轻信陌生“注销额度”来电' },
  // 保险公司（27 家）
  { name: '中国人寿', category: '银行与保险', number: '95519', aliases: ['中国人寿', '国寿', '人寿', 'chinalife'], domains: ['chinalife.com.cn', 'e-chinalife.com'], domainHints: ['chinalife'], officialPortal: '「中国人寿寿险」App → 官方客服，或拨打 95519' },
  { name: '中国人保', category: '银行与保险', number: '95518', aliases: ['中国人保', '人保', 'picc'], domains: ['picc.com'], domainHints: ['picc'], officialPortal: '「中国人保」App → 官方客服，或拨打 95518' },
  { name: '中国太平洋保险', category: '银行与保险', number: '95500', aliases: ['中国太平洋保险', '太平洋保险', '太保', 'cpic'], domains: ['cpic.com.cn'], domainHints: ['cpic', 'taipingyang'], officialPortal: '「太平洋保险」App → 官方客服，或拨打 95500' },
  { name: '新华保险', category: '银行与保险', number: '95567', aliases: ['新华保险', '新华人寿', 'newchinalife'], domains: ['newchinalife.com'], domainHints: ['newchinalife'], officialPortal: '「新华保险」App → 官方客服，或拨打 95567' },
  { name: '泰康保险', category: '银行与保险', number: '95522', aliases: ['泰康保险', '泰康人寿', '泰康', 'taikang'], domains: ['taikang.com'], domainHints: ['taikang'], officialPortal: '「泰生活」App → 官方客服，或拨打 95522' },
  { name: '中国太平', category: '银行与保险', number: '95589', aliases: ['中国太平', '太平保险', '太平人寿', 'cntaiping'], domains: ['cntaiping.com'], domainHints: ['cntaiping'], officialPortal: '「中国太平」App → 官方客服，或拨打 95589' },
  { name: '阳光保险', category: '银行与保险', number: '95510', aliases: ['阳光保险', '阳光财险', 'sinosig'], domains: ['sinosig.com'], domainHints: ['sinosig'], officialPortal: '「我家阳光」App → 官方客服，或拨打 95510' },
  { name: '众安保险', category: '银行与保险', number: '10109955', aliases: ['众安保险', '众安', 'zhongan'], domains: ['zhongan.com'], domainHints: ['zhongan'], officialPortal: '「众安保险」App → 我的保单，切勿轻信“保单自动扣费”陌生来电' },
  { name: '友邦人寿', category: '银行与保险', number: '4008203588', altNumbers: ['4008880308'], aliases: ['友邦保险', '友邦人寿', '友邦', 'aia'], domains: ['aia.com.cn'], domainHints: ['aia'], officialPortal: '「友邦友享」App → 官方客服，或拨打 400-820-3588' },
  { name: '富德生命人寿', category: '银行与保险', number: '95535', aliases: ['富德生命人寿', '富德生命', '生命人寿'], domains: ['sino-life.com'], domainHints: ['sino-life'], officialPortal: '「E动生命」App 或拨打 95535 核实保单' },
  { name: '中华联合保险', category: '银行与保险', number: '95585', aliases: ['中华联合保险', '中华保险', '中华财险'], domains: ['cic.cn'], domainHints: ['cic'], officialPortal: '「中华保」App 或拨打 95585 核实保单与理赔' },
  { name: '中国大地保险', category: '银行与保险', number: '95590', aliases: ['中国大地保险', '大地保险', '大地财险'], domains: ['ccic-net.com.cn'], domainHints: ['ccic'], officialPortal: '「大地超级」App 或拨打 95590 核实保单与理赔' },
  { name: '华泰保险', category: '银行与保险', number: '95509', aliases: ['华泰保险', '华泰财险', '华泰人寿', 'ehuatai'], domains: ['ehuatai.com'], domainHints: ['ehuatai'], officialPortal: '「华泰保险」官网或拨打 95509 核实保单' },
  { name: '永安保险', category: '银行与保险', number: '95502', aliases: ['永安保险', '永安财险'], domains: ['yaic.com.cn'], domainHints: ['yaic'], officialPortal: '通过永安保险官网或拨打 95502 核实保单与理赔' },
  { name: '大家保险', category: '银行与保险', number: '95569', aliases: ['大家保险', '大家人寿', '大家财险'], domains: ['djbx.com'], domainHints: ['djbx'], officialPortal: '「大家保险」App 或拨打 95569 核实保单' },
  { name: '中邮保险', category: '银行与保险', number: '4008909999', aliases: ['中邮保险', '中邮人寿'], domains: ['chinapost-life.com'], domainHints: ['chinapost-life'], officialPortal: '通过中邮保险官网/公众号或拨打 400-890-9999 核实保单' },
  { name: '百年人寿', category: '银行与保险', number: '95542', aliases: ['百年人寿', 'aeonlife'], domains: ['aeonlife.com.cn'], domainHints: ['aeonlife'], officialPortal: '通过百年人寿官方 App 或拨打 95542 核实保单' },
  { name: '弘康人寿', category: '银行与保险', number: '956097', aliases: ['弘康人寿', '弘康保险'], domains: ['hongkang-life.com'], domainHints: ['hongkang-life'], officialPortal: '通过弘康人寿官方渠道或拨打 956097 核实保单' },
  { name: '农银人寿', category: '银行与保险', number: '95581', aliases: ['农银人寿'], domains: ['abchinalife.cn'], domainHints: ['abchinalife'], officialPortal: '通过农银人寿官方渠道或拨打 95581 核实保单' },
  { name: '工银安盛人寿', category: '银行与保险', number: '95359', aliases: ['工银安盛人寿', '工银安盛'], domains: ['icbc-axa.com'], domainHints: ['icbc-axa'], officialPortal: '通过工银安盛官方 App 或拨打 95359 核实保单' },
  { name: '招商信诺人寿', category: '银行与保险', number: '95362', aliases: ['招商信诺人寿', '招商信诺'], domains: ['cignacmb.com'], domainHints: ['cignacmb'], officialPortal: '通过「完美人生」App 或拨打 95362 核实保单' },
  { name: '申能财险 / 原天安财险', category: '银行与保险', number: '95505', aliases: ['申能财险', '天安财险', '天安保险'], domains: ['95505.com.cn'], domainHints: ['95505'], officialPortal: '通过官方服务渠道或拨打 95505 核实保单与理赔' },
  { name: '华安保险', category: '银行与保险', number: '95556', aliases: ['华安保险', '华安财险', 'sinosafe'], domains: ['sinosafe.com.cn'], domainHints: ['sinosafe'], officialPortal: '通过华安保险官网或拨打 95556 核实保单与理赔' },
  { name: '紫金保险', category: '银行与保险', number: '95312', aliases: ['紫金保险', '紫金财险', 'zking'], domains: ['zking.com'], domainHints: ['zking'], officialPortal: '通过紫金保险官网/公众号或拨打 95312 核实保单' },
  { name: '国华人寿', category: '银行与保险', number: '95549', aliases: ['国华人寿', '国华保险'], domains: ['95549.com'], domainHints: ['95549'], officialPortal: '通过国华人寿官方 App 或拨打 95549 核实保单' },
  { name: '泰山保险', category: '银行与保险', number: '4001195579', aliases: ['泰山保险', '泰山财险'], domains: ['taishanpic.com'], domainHints: ['taishanpic'], officialPortal: '通过泰山保险官网或拨打 400-11-95579 核实保单与理赔' },
  { name: '中宏保险', category: '银行与保险', number: '95383', aliases: ['中宏保险', '中宏人寿'], domains: ['manulife-sinochem.com'], domainHints: ['manulife'], officialPortal: '通过「中宏官方服务」或拨打 95383 核实保单' },
  // 证券与基金机构（16 家，荐股/假券商 App 诈骗高发）
  { name: '中信证券', category: '银行与保险', number: '95548', aliases: ['中信证券', 'citics'], domains: ['citics.com'], domainHints: ['citics'], officialPortal: '「中信证券信e投」官方应用商店版 App 或拨打 95548，绝不点击陌生“内部荐股/机构席位”链接' },
  { name: '华泰证券', category: '银行与保险', number: '95597', aliases: ['华泰证券', '涨乐财富通', 'htsc'], domains: ['htsc.com.cn'], domainHints: ['htsc'], officialPortal: '「涨乐财富通」官方 App 或拨打 95597，警惕仿冒券商大宗交易软件' },
  { name: '国泰君安证券', category: '银行与保险', number: '95521', aliases: ['国泰君安', '国泰君安证券', '国泰海通', 'gtja'], domains: ['gtja.com'], domainHints: ['gtja'], officialPortal: '「国泰君安君弘」官方 App 或拨打 95521 核实开户与投顾身份' },
  { name: '中国银河证券', category: '银行与保险', number: '95551', aliases: ['银河证券', '中国银河证券'], domains: ['chinastock.com.cn'], domainHints: ['chinastock'], officialPortal: '「中国银河证券」官方 App 或拨打 95551 核实投顾资质' },
  { name: '招商证券', category: '银行与保险', number: '95565', aliases: ['招商证券', 'cmschina'], domains: ['cmschina.com'], domainHints: ['cmschina'], officialPortal: '「招商证券」官方 App 或拨打 95565，切勿私下向个人账户入金' },
  { name: '广发证券', category: '银行与保险', number: '95575', aliases: ['广发证券', '易淘金'], domains: ['gf.com.cn'], domainHints: ['gfzq'], officialPortal: '「广发易淘金」官方 App 或拨打 95575 核实投顾与活动真实性' },
  { name: '东方财富证券', category: '银行与保险', number: '95357', aliases: ['东方财富', '东方财富证券', 'eastmoney'], domains: ['eastmoney.com', '18.cn'], domainHints: ['eastmoney'], officialPortal: '「东方财富」官方 App 或拨打 95357，勿轻信陌生群聊“内幕票”' },
  { name: '中金财富证券', category: '银行与保险', number: '95532', aliases: ['中金财富', '中金证券', '中金公司', 'cicc'], domains: ['ciccwm.com', 'cicc.com'], domainHints: ['cicc', 'ciccwm'], officialPortal: '「中金财富」官方 App 或拨打 95532 核实工作人员身份' },
  { name: '中信建投证券', category: '银行与保险', number: '95587', aliases: ['中信建投', '中信建投证券', '蜻蜓点金', 'csc108'], domains: ['csc108.com'], domainHints: ['csc108'], officialPortal: '「蜻蜓点金」官方应用商店版 App 或拨打 95587，警惕假冒投顾群' },
  { name: '申万宏源证券', category: '银行与保险', number: '95523', aliases: ['申万宏源', '申万宏源证券', 'swhysc'], domains: ['swhysc.com'], domainHints: ['swhysc'], officialPortal: '「申万宏源大赢家」官方 App 或拨打 95523 核实投顾资质' },
  { name: '国信证券', category: '银行与保险', number: '95536', aliases: ['国信证券', '金太阳', 'guosen'], domains: ['guosen.com.cn'], domainHints: ['guosen'], officialPortal: '「金太阳」官方 App 或拨打 95536 核实开户与理财活动' },
  { name: '兴业证券', category: '银行与保险', number: '95562', aliases: ['兴业证券', '优理宝', 'xyzq'], domains: ['xyzq.com.cn'], domainHints: ['xyzq'], officialPortal: '「优理宝」官方 App 或拨打 95562 核实员工身份' },
  { name: '光大证券', category: '银行与保险', number: '95525', aliases: ['光大证券', '金阳光', 'ebscn'], domains: ['ebscn.com'], domainHints: ['ebscn'], officialPortal: '「金阳光」官方 App 或拨打 95525 核实业务与投顾身份' },
  { name: '长江证券', category: '银行与保险', number: '95579', aliases: ['长江证券', '长江e号'], domains: ['95579.com'], domainHints: ['95579'], officialPortal: '「长江e号」官方 App 或拨打 95579 核实投顾身份' },
  { name: '方正证券', category: '银行与保险', number: '95571', aliases: ['方正证券', '小方'], domains: ['foundersc.com'], domainHints: ['foundersc'], officialPortal: '「小方」官方 App 或拨打 95571 核实工作人员身份' },
  { name: '易方达基金', category: '银行与保险', number: '4008818088', aliases: ['易方达基金', '易方达', 'efunds'], domains: ['efunds.com.cn'], domainHints: ['efunds'], officialPortal: '通过「e钱包」官方 App 或拨打 400-881-8088，警惕假基金返利群' },

  // ==================== 支付、消费金融、电商与生活服务（50 家） ====================
  { name: '支付宝 / 网商银行', category: '支付与电商', number: '95188', aliases: ['支付宝', '蚂蚁', '花呗', '借呗', '网商银行', 'alipay'], domains: ['alipay.com', 'antgroup.com', 'mybank.cn'], domainHints: ['alipay', 'zhifubao', 'antgroup'], officialPortal: '打开「支付宝」App → 我的 → 我的客服（一切百万保障/花呗额度均在此核实）' },
  { name: '微信支付', category: '支付与电商', number: '95017', aliases: ['微信支付', '微信', '财付通', '百万保障', 'wechat'], domains: ['weixin.qq.com', 'pay.weixin.qq.com', 'tenpay.com'], domainHints: ['weixin', 'wechat', 'tenpay'], officialPortal: '打开「微信」→ 我 → 服务 → 钱包 → 消费者保护 → 帮助中心（百万保障完全免费）' },
  { name: '中国银联 / 云闪付', category: '支付与电商', number: '95516', aliases: ['中国银联', '银联', '云闪付', 'unionpay'], domains: ['unionpay.com', '95516.com'], domainHints: ['unionpay', '95516'], officialPortal: '「云闪付」App → 我的 → 在线客服，或拨打 95516' },
  { name: '拉卡拉', category: '支付与电商', number: '95016', altNumbers: ['4000860036'], aliases: ['拉卡拉', 'lakala'], domains: ['lakala.com'], domainHints: ['lakala'], officialPortal: '通过「拉卡拉」官方 App 或拨打 95016 核实 POS 机与押金退还' },
  { name: '翼支付', category: '支付与电商', number: '95106', aliases: ['翼支付', 'bestpay'], domains: ['bestpay.com.cn'], domainHints: ['bestpay'], officialPortal: '打开「翼支付」App → 我的 → 客服中心，或拨打 95106' },
  { name: '度小满', category: '支付与电商', number: '95055', aliases: ['度小满', '有钱花', '百度金融', 'duxiaoman'], domains: ['duxiaoman.com'], domainHints: ['duxiaoman'], officialPortal: '「度小满」App 内联系官方客服，警惕“注销网贷额度/影响征信”骗局' },
  { name: '奇富借条（360借条）', category: '支付与电商', number: '4006030360', aliases: ['360借条', '奇富借条', '奇富科技', '360数科'], domains: ['qifu.com', '360shuke.com'], domainHints: ['360jietiao', '360shuke'], officialPortal: '打开「奇富借条」App 核实账户，正规平台绝不会收“解冻费/刷流水”' },
  { name: '招联消费金融', category: '支付与电商', number: '95786', altNumbers: ['4000012222'], aliases: ['招联金融', '招联消费金融', '招联好期贷'], domains: ['mucfc.com'], domainHints: ['mucfc'], officialPortal: '打开「招联金融」App 或拨打 95786 核实额度与还款状态' },
  { name: '马上消费金融', category: '支付与电商', number: '95090', aliases: ['马上消费金融', '马上金融', '安逸花'], domains: ['msxf.com'], domainHints: ['msxf'], officialPortal: '打开「安逸花」App 或拨打 95090 核实账户，切勿轻信陌生“注销账户”电话' },
  { name: '淘宝 / 天猫', category: '支付与电商', number: '9510211', aliases: ['淘宝', '天猫', 'taobao', 'tmall'], domains: ['taobao.com', 'tmall.com'], domainHints: ['taobao', 'tmall'], officialPortal: '打开「淘宝」App → 我的淘宝 → 官方客服，售后退款只在原订单页面办理' },
  { name: '闲鱼', category: '支付与电商', number: '9510222', aliases: ['闲鱼', 'xianyu', 'goofish'], domains: ['goofish.com', '2.taobao.com'], domainHints: ['xianyu', 'goofish'], officialPortal: '「闲鱼」App 内订单页联系客服，绝不脱离平台加微信/QQ 交易或扫码解冻' },
  { name: '京东', category: '支付与电商', number: '950618', aliases: ['京东', '京东金融', '白条', '金条', 'jd'], domains: ['jd.com'], domainHints: ['jd', 'jingdong', 'jdpay'], officialPortal: '打开「京东」App → 我的 → 客户服务，切勿跳出 App 私下理赔或注销白条' },
  { name: '抖音电商', category: '支付与电商', number: '95152', aliases: ['抖音电商', '抖音', 'douyin'], domains: ['douyin.com'], domainHints: ['douyin'], officialPortal: '打开「抖音」App → 我 → 右上角菜单 → 我的客服（直播会员/扣费均可直接查看）' },
  { name: '拼多多', category: '支付与电商', number: '4008822528', aliases: ['拼多多', 'pdd', 'pinduoduo'], domains: ['pinduoduo.com', 'yangkeduo.com'], domainHints: ['pinduoduo', 'pdd'], officialPortal: '打开「拼多多」App → 个人中心 → 官方客服，切勿扫描陌生快递卡片二维码' },
  { name: '小红书', category: '支付与电商', number: '95218999', aliases: ['小红书', 'xiaohongshu'], domains: ['xiaohongshu.com'], domainHints: ['xiaohongshu'], officialPortal: '打开「小红书」App → 我 → 左上角菜单 → 帮助与客服，勿轻信站外导流链接' },
  { name: '快手', category: '支付与电商', number: '4000066666', aliases: ['快手', 'kuaishou'], domains: ['kuaishou.com'], domainHints: ['kuaishou'], officialPortal: '打开「快手」App → 侧边栏 → 客服中心，切勿私下加群取消扣费' },
  { name: '苏宁易购 / 苏宁金融', category: '支付与电商', number: '95177', altNumbers: ['4008365365'], aliases: ['苏宁易购', '苏宁金融', '苏宁', 'suning'], domains: ['suning.com'], domainHints: ['suning'], officialPortal: '打开「苏宁易购」App → 我的 → 客服中心，或拨打 95177 / 400-836-5365' },
  { name: '美团', category: '支付与电商', number: '10107888', aliases: ['美团', 'meituan'], domains: ['meituan.com'], domainHints: ['meituan'], officialPortal: '打开「美团」App → 我的 → 客服中心，所有退款均原路退回' },
  { name: '饿了么', category: '支付与电商', number: '10105757', aliases: ['饿了么', 'eleme'], domains: ['ele.me'], domainHints: ['eleme'], officialPortal: '打开「饿了么」App → 我的 → 我的客服核实订单与会员状态' },
  { name: '盒马', category: '支付与电商', number: '9510217', aliases: ['盒马', '盒马鲜生', 'freshippo'], domains: ['freshippo.com'], domainHints: ['freshippo', 'hema'], officialPortal: '打开「盒马」App → 我的 → 客服中心，或拨打 9510217' },
  { name: '得物', category: '支付与电商', number: '952851', aliases: ['得物', '毒app', 'dewu', 'poizon'], domains: ['dewu.com', 'poizon.com'], domainHints: ['dewu', 'poizon'], officialPortal: '打开「得物」App → 我 → 客服中心，切勿点击站外“假货理赔”链接' },
  { name: '唯品会', category: '支付与电商', number: '4006789888', aliases: ['唯品会', 'vipshop'], domains: ['vip.com'], domainHints: ['vipshop'], officialPortal: '打开「唯品会」App → 个人中心 → 在线客服核实订单' },
  { name: '携程旅行', category: '支付与电商', number: '95010', aliases: ['携程旅行', '携程', 'ctrip'], domains: ['ctrip.com', 'trip.com'], domainHints: ['ctrip'], officialPortal: '打开「携程旅行」App → 我的 → 客服，机票酒店退改签只在订单页办理' },
  { name: '飞猪旅行', category: '支付与电商', number: '9510208', aliases: ['飞猪旅行', '飞猪', 'fliggy'], domains: ['fliggy.com'], domainHints: ['fliggy', 'feizhu'], officialPortal: '打开「飞猪」App → 订单页 → 客服核实机票/酒店退改签，切勿轻信短信理赔' },
  { name: '去哪儿旅行', category: '支付与电商', number: '95117', altNumbers: ['4006112366'], aliases: ['去哪儿', '去哪儿网', 'qunar'], domains: ['qunar.com'], domainHints: ['qunar'], officialPortal: '打开「去哪儿旅行」App → 我的 → 客服中心核实行程状态' },
  { name: '同程旅行', category: '支付与电商', number: '95711', altNumbers: ['4007777777'], aliases: ['同程旅行', '同程', '同程艺龙'], domains: ['ly.com'], domainHints: ['tongcheng'], officialPortal: '打开「同程旅行」App 或小程序 → 订单页客服核实行程' },
  { name: '滴滴出行', category: '支付与电商', number: '4000000999', aliases: ['滴滴出行', '滴滴', 'didi'], domains: ['didiglobal.com', 'xiaojukeji.com'], domainHints: ['didi'], officialPortal: '打开「滴滴出行」App → 我的 → 客服中心核实行程与账单' },
  { name: '58同城', category: '支付与电商', number: '10105858', aliases: ['58同城', '五八同城'], domains: ['58.com'], domainHints: ['58tongcheng'], officialPortal: '在「58同城」App 内联系官方客服，警惕站外租房/兼职刷单引流' },
  { name: '贝壳找房', category: '支付与电商', number: '10106188', aliases: ['贝壳找房', '贝壳'], domains: ['ke.com'], domainHints: ['beike'], officialPortal: '在「贝壳找房」App 核验经纪人身份与房源编号，绝不向陌生个人账户打定金' },
  { name: '链家', category: '支付与电商', number: '10109666', altNumbers: ['4007001001'], aliases: ['链家', '链家地产', 'lianjia'], domains: ['lianjia.com'], domainHints: ['lianjia'], officialPortal: '通过「链家」App 或 10109666 核验经纪人及签约账户' },
  { name: '货拉拉', category: '支付与电商', number: '10103636', aliases: ['货拉拉', 'huolala'], domains: ['huolala.cn'], domainHints: ['huolala'], officialPortal: '通过「货拉拉」App 内客服核实运单与费用，勿脱离平台私下转账' },
  { name: '爱奇艺', category: '支付与电商', number: '4009237171', aliases: ['爱奇艺', 'iqiyi'], domains: ['iqiyi.com'], domainHints: ['iqiyi'], officialPortal: '打开「爱奇艺」App → 我的 → 帮助与反馈，切勿轻信陌生“自动续费扣款”来电' },
  { name: '优酷', category: '支付与电商', number: '4008100580', altNumbers: ['4008103568'], aliases: ['优酷', '优酷视频', 'youku'], domains: ['youku.com'], domainHints: ['youku'], officialPortal: '打开「优酷」App → 我的 → 客服中心核实会员与扣费记录' },
  { name: '网易官方客服', category: '支付与电商', number: '95163', aliases: ['网易', '网易游戏', '网易严选', 'netease'], domains: ['netease.com', '163.com'], domainHints: ['netease'], officialPortal: '通过网易官方产品内客服中心或拨打 95163 核实游戏/账号安全（切勿轻信陌生个人 @163.com 邮件）' },
  { name: '腾讯视频', category: '支付与电商', number: '4009700988', aliases: ['腾讯视频', '极光tv'], domains: ['v.qq.com'], domainHints: ['vqq'], officialPortal: '打开「腾讯视频」App → 个人中心 → 帮助与反馈核实会员与自动续费' },
  { name: '哔哩哔哩（B站）', category: '支付与电商', number: '4001782233', aliases: ['哔哩哔哩', 'b站', 'bilibili'], domains: ['bilibili.com'], domainHints: ['bilibili'], officialPortal: '打开「哔哩哔哩」App → 我的 → 联系客服，警惕假冒大会员自动扣费来电' },
  { name: '芒果TV', category: '支付与电商', number: '4009770770', aliases: ['芒果tv', '芒果视频', 'mgtv'], domains: ['mgtv.com'], domainHints: ['mgtv'], officialPortal: '打开「芒果TV」App → 我的 → 客服中心核实会员扣费状态' },
  { name: '喜马拉雅', category: '支付与电商', number: '4008385616', aliases: ['喜马拉雅', 'ximalaya'], domains: ['ximalaya.com'], domainHints: ['ximalaya'], officialPortal: '打开「喜马拉雅」App → 我的 → 帮助与反馈核实有声书/兼职配音真伪' },
  { name: '网易云音乐', category: '支付与电商', number: '95163298', aliases: ['网易云音乐', '网易云'], domains: ['music.163.com'], domainHints: ['music163'], officialPortal: '打开「网易云音乐」App → 侧边栏 → 客服中心核实黑胶会员扣费' },
  { name: '知乎', category: '支付与电商', number: '4009190001', aliases: ['知乎', 'zhihu'], domains: ['zhihu.com'], domainHints: ['zhihu'], officialPortal: '打开「知乎」App → 我的 → 帮助与客服核实盐选会员与账号安全' },
  { name: '微博官方客服', category: '支付与电商', number: '4000960960', aliases: ['微博', '新浪微博', 'weibo'], domains: ['weibo.com'], domainHints: ['weibo'], officialPortal: '打开「微博」App → 我 → 客服中心，警惕站外打赏/刷单引流' },
  { name: '百度官方客服', category: '支付与电商', number: '4009216900', aliases: ['百度', '百度网盘', 'baidu'], domains: ['baidu.com'], domainHints: ['baidu'], officialPortal: '通过百度/百度网盘 App 内客服核实会员与账号安全' },
  { name: '麦当劳中国', category: '支付与电商', number: '4009200205', aliases: ['麦当劳', 'mcdonalds'], domains: ['mcdonalds.com.cn'], domainHints: ['mcdonalds'], officialPortal: '通过「麦当劳」官方 App/小程序核实订单与会员券，警惕低价代点诈骗' },
  { name: '肯德基', category: '支付与电商', number: '4008823823', aliases: ['肯德基', 'kfc'], domains: ['kfc.com.cn'], domainHints: ['kfc'], officialPortal: '通过「肯德基」官方 App/小程序核实订单与礼品卡' },
  { name: '瑞幸咖啡', category: '支付与电商', number: '4000100100', aliases: ['瑞幸咖啡', '瑞幸', 'luckin'], domains: ['lkcoffee.com'], domainHints: ['lkcoffee'], officialPortal: '打开「瑞幸咖啡」官方 App/小程序核实订单与储值卡' },
  { name: '星巴克中国', category: '支付与电商', number: '4008206998', aliases: ['星巴克', 'starbucks'], domains: ['starbucks.com.cn'], domainHints: ['starbucks'], officialPortal: '打开「星巴克」官方 App 核实星礼卡与订单' },
  { name: '叮咚买菜', category: '支付与电商', number: '4006687959', aliases: ['叮咚买菜', '叮咚'], domains: ['100.me'], domainHints: ['dingdong'], officialPortal: '打开「叮咚买菜」App → 我的 → 客服核实退款与会员' },
  { name: '山姆会员商店', category: '支付与电商', number: '4006336868', aliases: ['山姆', '山姆会员商店', 'samsclub'], domains: ['samsclub.cn'], domainHints: ['samsclub'], officialPortal: '打开「山姆会员商店」App 核实会籍与售后，警惕“低价代购/退会费”诈骗' },
  { name: '永辉超市', category: '支付与电商', number: '4000601933', aliases: ['永辉超市', '永辉生活'], domains: ['yonghui.com.cn'], domainHints: ['yonghui'], officialPortal: '打开「永辉生活」App → 客服中心核实订单与储值卡' },
  { name: '自如', category: '支付与电商', number: '4001001111', aliases: ['自如', '自如租房', 'ziroom'], domains: ['ziroom.com'], domainHints: ['ziroom'], officialPortal: '在「自如」官方 App 内签约缴费，绝不向陌生个人账户私下打房租押金' },

  // ==================== 快递物流（22 家） ====================
  { name: '顺丰速运', category: '快递物流', number: '95338', aliases: ['顺丰速运', '顺丰', 'sf'], domains: ['sf-express.com'], domainHints: ['sf', 'sf-express', 'shunfeng'], officialPortal: '「顺丰速运」小程序或 App 内查询运单与理赔，绝不私下加群或开屏幕共享' },
  { name: '京东物流', category: '快递物流', number: '950616', aliases: ['京东物流', '京东快递', 'jdl'], domains: ['jdl.com'], domainHints: ['jdl'], officialPortal: '「京东快递」小程序或京东 App 内查询物流与理赔' },
  { name: '中通快递', category: '快递物流', number: '95311', aliases: ['中通快递', '中通', 'zto'], domains: ['zto.com'], domainHints: ['zto', 'zhongtong'], officialPortal: '通过购物平台原订单或「中通快递」官方 App 核实物流状态' },
  { name: '圆通速递', category: '快递物流', number: '95554', aliases: ['圆通速递', '圆通', 'yto'], domains: ['yto.net.cn'], domainHints: ['yto', 'yuantong'], officialPortal: '通过购物平台原订单或「圆通速递」官方 App 核实物流状态' },
  { name: '韵达快递', category: '快递物流', number: '95546', aliases: ['韵达快递', '韵达', 'yunda'], domains: ['yundaex.com'], domainHints: ['yunda'], officialPortal: '通过购物平台原订单或「韵达快递」官方 App 核实物流状态' },
  { name: '申通快递', category: '快递物流', number: '95543', aliases: ['申通快递', '申通', 'sto'], domains: ['sto.cn'], domainHints: ['sto', 'shentong'], officialPortal: '通过购物平台原订单或「申通快递」官方 App 核实物流状态' },
  { name: '中国邮政 EMS', category: '快递物流', number: '11183', aliases: ['中国邮政', '邮政快递', '邮政速递', 'ems'], domains: ['ems.com.cn', 'chinapost.com.cn'], domainHints: ['ems', 'chinapost'], officialPortal: '「EMS 中国邮政速递物流」官网/小程序查询，或拨打 11183' },
  { name: '德邦快递', category: '快递物流', number: '95353', aliases: ['德邦快递', '德邦物流', '德邦', 'deppon'], domains: ['deppon.com'], domainHints: ['deppon', 'debang'], officialPortal: '「德邦快递」App 或小程序查询运单，勿轻信陌生“丢件双倍赔付”电话' },
  { name: '极兔速递', category: '快递物流', number: '956025', aliases: ['极兔速递', '极兔', 'jtexpress'], domains: ['jtexpress.com.cn'], domainHints: ['jtexpress', 'jitu'], officialPortal: '「极兔速递」小程序或购物平台原订单核实物流' },
  { name: '菜鸟裹裹', category: '快递物流', number: '9519666', aliases: ['菜鸟裹裹', '菜鸟驿站', '菜鸟', 'cainiao'], domains: ['cainiao.com'], domainHints: ['cainiao'], officialPortal: '打开「菜鸟」App 查看包裹状态，警惕“快递驿站/取件码异常”引流诈骗' },
  { name: '跨越速运', category: '快递物流', number: '95324', aliases: ['跨越速运', '跨越'], domains: ['ky-express.com'], domainHints: ['ky-express'], officialPortal: '「跨越速运」官方 App 或小程序查单，或拨打 95324' },
  { name: '安能物流', category: '快递物流', number: '95344', aliases: ['安能物流', '安能'], domains: ['ane56.com'], domainHints: ['ane56'], officialPortal: '「安能物流」小程序/官网查单，或拨打 95344' },
  { name: '百世快运 / 百世快递', category: '快递物流', number: '95320', aliases: ['百世快运', '百世快递', '百世'], domains: ['800best.com'], domainHints: ['800best'], officialPortal: '「百世快运」官方小程序/官网查单，或拨打 95320' },
  { name: '壹米滴答', category: '快递物流', number: '95058', aliases: ['壹米滴答'], domains: ['yimidida.com'], domainHints: ['yimidida'], officialPortal: '「壹米滴答」官方小程序/官网查单，或拨打 95058' },
  { name: '顺心捷达', category: '快递物流', number: '4000300688', aliases: ['顺心捷达'], domains: ['sxjdfreight.com'], domainHints: ['sxjdfreight'], officialPortal: '「顺心捷达」官方小程序/官网查单，或拨打 4000-300-688' },
  { name: 'DHL 中外运敦豪', category: '快递物流', number: '95538', aliases: ['dhl', '中外运敦豪', '敦豪'], domains: ['dhl.com', '5idhl.cn'], domainHints: ['dhl'], officialPortal: '在 DHL 官网（dhl.com）查单，警惕“国际包裹被海关扣留需缴清关费”诈骗' },
  { name: 'FedEx 联邦快递', category: '快递物流', number: '4008861888', aliases: ['fedex', '联邦快递'], domains: ['fedex.com'], domainHints: ['fedex'], officialPortal: '在 FedEx 官网（fedex.com）查单，切勿向陌生个人账户汇清关费' },
  { name: 'UPS 联合包裹', category: '快递物流', number: '4008208388', aliases: ['ups', '联合包裹'], domains: ['ups.com'], domainHints: ['ups'], officialPortal: '在 UPS 官网（ups.com）查单，警惕仿冒国际快递清关短信链接' },
  { name: '宅急送', category: '快递物流', number: '4006789000', aliases: ['宅急送', 'zjs'], domains: ['zjs.com.cn'], domainHints: ['zjs'], officialPortal: '通过宅急送官网（zjs.com.cn）或拨打 400-678-9000 查单' },
  { name: '优速快递', category: '快递物流', number: '95349', aliases: ['优速快递', '优速物流'], domains: ['uc56.com'], domainHints: ['uc56'], officialPortal: '通过优速官网或拨打 95349 核实运单状态' },
  { name: '闪送', category: '快递物流', number: '4006126688', aliases: ['闪送', 'ishansong'], domains: ['ishansong.com'], domainHints: ['ishansong'], officialPortal: '打开「闪送」App 核实同城订单，警惕诱导用闪送寄送现金/黄金的诈骗' },
  { name: '达达快送', category: '快递物流', number: '4009919512', aliases: ['达达快送', '达达'], domains: ['imdada.cn'], domainHints: ['imdada'], officialPortal: '打开「达达快送」App 核实订单，警惕陌生人要求用同城跑腿寄送现金或购物卡' },

  // ==================== 出行与航空（30 家，机票退改签诈骗高发） ====================
  { name: '铁路 12306', category: '出行与航空', number: '12306', aliases: ['12306', '铁路', '火车票', '高铁'], domains: ['12306.cn'], domainHints: ['12306'], officialPortal: '打开「铁路 12306」官方 App 查看车票与退改签，一切退票费均原路退回' },
  { name: '中国国际航空', category: '出行与航空', number: '95583', aliases: ['中国国际航空', '中国国航', '国际航空', '国航', 'airchina'], domains: ['airchina.com.cn'], domainHints: ['airchina'], officialPortal: '打开「中国国航」App 或原购票平台查航班动态，绝不下载屏幕共享软件办理赔' },
  { name: '中国东方航空', category: '出行与航空', number: '95530', aliases: ['中国东方航空', '东方航空', '东航', 'ceair'], domains: ['ceair.com'], domainHints: ['ceair'], officialPortal: '打开「东方航空」App 查航班延误/取消状态，延误理赔不会要求验证银行卡余额' },
  { name: '中国南方航空', category: '出行与航空', number: '95539', aliases: ['中国南方航空', '南方航空', '南航', 'csair'], domains: ['csair.com'], domainHints: ['csair'], officialPortal: '打开「南方航空」App 核实航班状态，切勿点击陌生退改签短信链接' },
  { name: '海南航空', category: '出行与航空', number: '95339', aliases: ['海南航空', '海航', 'hnair'], domains: ['hnair.com'], domainHints: ['hnair'], officialPortal: '打开「海南航空」App 或拨打 95339 核实航班动态' },
  { name: '厦门航空', category: '出行与航空', number: '95557', aliases: ['厦门航空', '厦航', 'xiamenair'], domains: ['xiamenair.com'], domainHints: ['xiamenair'], officialPortal: '打开「厦门航空」App 或拨打 95557 核实航班动态' },
  { name: '深圳航空', category: '出行与航空', number: '95361', aliases: ['深圳航空', '深航', 'shenzhenair'], domains: ['shenzhenair.com'], domainHints: ['shenzhenair'], officialPortal: '打开「深圳航空」App 或拨打 95361 核实航班动态' },
  { name: '四川航空', category: '出行与航空', number: '95378', aliases: ['四川航空', '川航', 'sichuanair'], domains: ['sichuanair.com'], domainHints: ['sichuanair'], officialPortal: '打开「四川航空」App 或拨打 95378 核实航班动态' },
  { name: '春秋航空', category: '出行与航空', number: '95524', aliases: ['春秋航空', '春秋', 'ch.com'], domains: ['ch.com'], domainHints: ['springair'], officialPortal: '打开「春秋航空」App 或拨打 95524 核实航班动态' },
  { name: '吉祥航空', category: '出行与航空', number: '95520', aliases: ['吉祥航空', 'juneyao'], domains: ['juneyaoair.com'], domainHints: ['juneyao'], officialPortal: '打开「吉祥航空」App 或拨打 95520 核实航班动态' },
  { name: '山东航空', category: '出行与航空', number: '95369', aliases: ['山东航空', '山航', 'sda'], domains: ['sda.cn'], domainHints: ['shandongair'], officialPortal: '打开「山东航空」App 或拨打 95369 核实航班动态' },
  { name: '首都航空', category: '出行与航空', number: '95375', aliases: ['首都航空', '首航', 'jdair'], domains: ['jdair.net'], domainHints: ['jdair'], officialPortal: '打开「首都航空」官方 App 或拨打 95375 核实航班状态' },
  { name: '天津航空', category: '出行与航空', number: '95350', aliases: ['天津航空', '天航'], domains: ['tianjin-air.com'], domainHints: ['tianjin-air'], officialPortal: '打开「天津航空」官方 App 或拨打 95350 核实航班动态' },
  { name: '西部航空', category: '出行与航空', number: '95373', aliases: ['西部航空', 'westair'], domains: ['westair.cn'], domainHints: ['westair'], officialPortal: '打开「西部航空」官网或拨打 95373 核实航班动态' },
  { name: '祥鹏航空', category: '出行与航空', number: '95326', aliases: ['祥鹏航空', 'luckyair'], domains: ['luckyair.net'], domainHints: ['luckyair'], officialPortal: '打开「祥鹏航空」官网或拨打 95326 核实航班动态' },
  { name: '华夏航空', category: '出行与航空', number: '95332', aliases: ['华夏航空', 'chinaexpressair'], domains: ['chinaexpressair.com'], domainHints: ['chinaexpressair'], officialPortal: '打开「华夏航空」官网或拨打 95332 核实航班动态' },
  { name: '长龙航空', category: '出行与航空', number: '956199', aliases: ['长龙航空', 'loongair'], domains: ['loongair.cn'], domainHints: ['loongair'], officialPortal: '打开「长龙航空」官网或拨打 956199 核实航班动态' },
  { name: '奥凯航空', category: '出行与航空', number: '95307', aliases: ['奥凯航空', 'okair'], domains: ['okair.net'], domainHints: ['okair'], officialPortal: '打开「奥凯航空」官网或拨打 95307 核实航班动态' },
  { name: '东海航空', category: '出行与航空', number: '4000888666', aliases: ['东海航空', 'donghaiair'], domains: ['donghaiair.com'], domainHints: ['donghaiair'], officialPortal: '打开「东海航空」官网或拨打 400-088-8666 核实航班动态' },
  { name: 'T3出行', category: '出行与航空', number: '10100077', aliases: ['t3出行', 't3'], domains: ['t3go.cn'], domainHints: ['t3go'], officialPortal: '打开「T3出行」App → 客服中心核实行程与订单' },
  { name: '曹操出行', category: '出行与航空', number: '4006866666', aliases: ['曹操出行', '曹操专车'], domains: ['caocao.cn'], domainHints: ['caocao'], officialPortal: '打开「曹操出行」App → 客服中心核实行程与费用' },
  { name: '哈啰出行', category: '出行与航空', number: '4009100000', aliases: ['哈啰出行', '哈啰', '哈罗单车'], domains: ['hello-inc.com'], domainHints: ['hello-inc'], officialPortal: '打开「哈啰」App → 我的 → 客服中心核实扣费与押金' },
  { name: '西藏航空', category: '出行与航空', number: '956096', aliases: ['西藏航空', '藏航'], domains: ['tibetairlines.com.cn'], domainHints: ['tibetairlines'], officialPortal: '打开「西藏航空」官方 App 或拨打 956096 核实航班动态' },
  { name: '成都航空', category: '出行与航空', number: '956028', aliases: ['成都航空'], domains: ['cdal.com.cn'], domainHints: ['cdal'], officialPortal: '打开「成都航空」官网或拨打 956028 核实航班动态' },
  { name: '河北航空', category: '出行与航空', number: '031196699', altNumbers: ['96699'], aliases: ['河北航空', '冀航'], domains: ['hbhk.com.cn'], domainHints: ['hbhk'], officialPortal: '打开「河北航空」官网或拨打 0311-96699 核实航班动态' },
  { name: '昆明航空', category: '出行与航空', number: '95370', aliases: ['昆明航空', '昆航'], domains: ['airkunming.com'], domainHints: ['airkunming'], officialPortal: '打开「昆明航空」官网或拨打 95370 核实航班动态' },
  { name: '瑞丽航空', category: '出行与航空', number: '952801', aliases: ['瑞丽航空'], domains: ['rlair.net'], domainHints: ['rlair'], officialPortal: '打开「瑞丽航空」官网或拨打 952801 核实航班动态' },
  { name: '神州租车', category: '出行与航空', number: '4006166666', aliases: ['神州租车', '神州专车'], domains: ['zuche.com'], domainHints: ['zuche'], officialPortal: '打开「神州租车」官方 App 核实租车订单与违章押金' },
  { name: '一嗨租车', category: '出行与航空', number: '4008886608', aliases: ['一嗨租车', '一嗨'], domains: ['1hai.cn'], domainHints: ['1hai'], officialPortal: '打开「一嗨租车」官方 App 核实订单与押金退还' },
  { name: '高德打车 / 高德地图', category: '出行与航空', number: '4008100080', aliases: ['高德打车', '高德地图', '高德', 'amap'], domains: ['amap.com'], domainHints: ['amap'], officialPortal: '打开「高德地图」App → 我的 → 帮助与反馈核实打车订单与扣费' },

  // ==================== 运营商、科技、车企与家电（32 家） ====================
  { name: '中国移动', category: '运营商与科技', number: '10086', aliases: ['中国移动', '移动', 'cmcc'], domains: ['10086.cn'], domainHints: ['10086', 'chinamobile'], officialPortal: '「中国移动」App 查询话费与积分兑换，警惕“积分清零”钓鱼短信' },
  { name: '中国联通', category: '运营商与科技', number: '10010', aliases: ['中国联通', '联通', 'unicom'], domains: ['10010.com', 'chinaunicom.com.cn'], domainHints: ['10010', 'unicom'], officialPortal: '「中国联通」App 查询业务与账单，或直接拨打 10010' },
  { name: '中国电信', category: '运营商与科技', number: '10000', aliases: ['中国电信', '电信', 'chinatelecom'], domains: ['189.cn', 'chinatelecom.com.cn'], domainHints: ['chinatelecom', '10000'], officialPortal: '「中国电信」App 查询业务与账单，或直接拨打 10000' },
  { name: '中国广电', category: '运营商与科技', number: '10099', aliases: ['中国广电', '广电'], domains: ['10099.com.cn'], domainHints: ['10099'], officialPortal: '「中国广电」App 或拨打 10099 核实号码与套餐' },
  { name: 'Apple 官方支持', category: '运营商与科技', number: '4006668800', aliases: ['苹果', 'apple', 'icloud', 'facetime'], domains: ['apple.com', 'apple.com.cn'], domainHints: ['apple', 'icloud'], officialPortal: 'Apple 绝不会通过陌生 FaceTime 来电要求关闭扣费或提供 Apple ID 验证码' },
  { name: '华为官方客服', category: '运营商与科技', number: '950800', aliases: ['华为', 'huawei'], domains: ['huawei.com', 'consumer.huawei.com'], domainHints: ['huawei'], officialPortal: '通过手机内置「我的华为」App 或拨打 950800 核实售后' },
  { name: '小米官方客服', category: '运营商与科技', number: '950816', aliases: ['小米', 'xiaomi', 'mi'], domains: ['mi.com', 'xiaomi.com'], domainHints: ['xiaomi'], officialPortal: '通过「小米商城」App 客服或拨打 950816 核实售后' },
  { name: 'OPPO 官方客服', category: '运营商与科技', number: '95018', altNumbers: ['4001095018'], aliases: ['oppo', '一加'], domains: ['oppo.com', 'oneplus.com'], domainHints: ['oppo'], officialPortal: '通过手机内置「我的 OPPO」App 或拨打 95018 核实售后' },
  { name: 'vivo 官方客服', category: '运营商与科技', number: '95033', aliases: ['vivo', 'iqoo'], domains: ['vivo.com.cn', 'vivo.com'], domainHints: ['vivo'], officialPortal: '通过手机内置「vivo官网」App 或拨打 95033 核实售后' },
  { name: '荣耀官方客服', category: '运营商与科技', number: '95030', altNumbers: ['4000095030'], aliases: ['荣耀', 'honor'], domains: ['honor.com'], domainHints: ['honor'], officialPortal: '通过手机内置「我的荣耀」App 或拨打 95030 核实售后' },
  { name: '联想官方客服', category: '运营商与科技', number: '4009908888', altNumbers: ['4001006000'], aliases: ['联想', 'lenovo', 'thinkpad'], domains: ['lenovo.com.cn', 'lenovo.com'], domainHints: ['lenovo'], officialPortal: '通过联想官网（lenovo.com.cn）或拨打 400-990-8888 核实售后' },
  { name: '腾讯官方客服', category: '运营商与科技', number: '4006700700', aliases: ['腾讯客服', '腾讯', 'qq', 'tencent'], domains: ['qq.com', 'tencent.com', 'kf.qq.com'], domainHints: ['tencent'], officialPortal: '通过微信/QQ 内官方「腾讯客服」小程序核实账号安全，切勿轻信私聊封号威胁' },
  { name: '阿里云', category: '运营商与科技', number: '95187', altNumbers: ['4008013260'], aliases: ['阿里云', 'aliyun'], domains: ['aliyun.com', 'alibabacloud.com'], domainHints: ['aliyun'], officialPortal: '登录阿里云控制台提交工单或拨打 95187，警惕“域名/备案到期”钓鱼邮件' },
  { name: '腾讯云', category: '运营商与科技', number: '95716', altNumbers: ['4009100100'], aliases: ['腾讯云'], domains: ['cloud.tencent.com'], domainHints: ['qcloud'], officialPortal: '登录腾讯云控制台核实账单与备案状态，或拨打 95716' },
  { name: '华为云', category: '运营商与科技', number: '950808', altNumbers: ['4000955988'], aliases: ['华为云', 'huaweicloud'], domains: ['huaweicloud.com'], domainHints: ['huaweicloud'], officialPortal: '登录华为云控制台核实账单与安全告警，或拨打 950808' },
  { name: '比亚迪汽车', category: '运营商与科技', number: '950858', altNumbers: ['4008303666', '4000096633'], aliases: ['比亚迪汽车', '比亚迪', 'byd'], domains: ['byd.com', 'bydauto.com.cn'], domainHints: ['bydauto'], officialPortal: '通过「比亚迪王朝/海洋」官方 App 或拨打 950858 / 400-830-3666 核实购车与售后' },
  { name: '蔚来汽车', category: '运营商与科技', number: '4009996699', aliases: ['蔚来汽车', '蔚来', 'nio'], domains: ['nio.cn', 'nio.com'], domainHints: ['nio'], officialPortal: '通过「NIO」官方 App 或拨打 400-999-6699 核实服务与订单' },
  { name: '理想汽车', category: '运营商与科技', number: '4006860900', aliases: ['理想汽车', 'lixiang'], domains: ['lixiang.com'], domainHints: ['lixiang'], officialPortal: '通过「理想汽车」官方 App 或拨打 400-686-0900 核实订单与售后' },
  { name: '小鹏汽车', category: '运营商与科技', number: '4007836688', altNumbers: ['4008193388'], aliases: ['小鹏汽车', '小鹏', 'xiaopeng', 'xpeng'], domains: ['xiaopeng.com'], domainHints: ['xiaopeng', 'xpeng'], officialPortal: '通过「小鹏汽车」官方 App 或拨打 400-783-6688 核实订单与售后' },
  { name: '特斯拉中国', category: '运营商与科技', number: '4009100707', aliases: ['特斯拉', 'tesla'], domains: ['tesla.cn', 'tesla.com'], domainHints: ['tesla'], officialPortal: '通过「Tesla」官方 App 或拨打 400-910-0707 核实购车款项与救援' },
  { name: '大疆创新', category: '运营商与科技', number: '4007000303', aliases: ['大疆创新', '大疆', 'dji'], domains: ['dji.com'], domainHints: ['dji'], officialPortal: '通过大疆官网（dji.com）或拨打 400-700-0303 核实售后与维修' },
  { name: '海尔官方客服', category: '运营商与科技', number: '95179', altNumbers: ['4006999999'], aliases: ['海尔', 'haier'], domains: ['haier.com'], domainHints: ['haier'], officialPortal: '通过「海尔智家」App 或拨打 95179 预约官方上门维修，警惕山寨维修电话' },
  { name: '美的官方客服', category: '运营商与科技', number: '4008899315', aliases: ['美的', 'midea'], domains: ['midea.com'], domainHints: ['midea'], officialPortal: '通过「美的美居」App 或拨打 400-8899-315 核实官方售后' },
  { name: '格力官方客服', category: '运营商与科技', number: '95082', altNumbers: ['4008365315'], aliases: ['格力', 'gree'], domains: ['gree.com'], domainHints: ['gree'], officialPortal: '通过「格力董明珠店」或拨打 95082 / 400-836-5315 预约官方售后' },
  { name: '三星中国', category: '运营商与科技', number: '4008105858', aliases: ['三星', 'samsung'], domains: ['samsung.com'], domainHints: ['samsung'], officialPortal: '通过三星官网（samsung.com）或拨打 400-810-5858 预约官方售后' },
  { name: '戴尔中国', category: '运营商与科技', number: '4008868616', aliases: ['戴尔', 'dell'], domains: ['dell.com'], domainHints: ['dell'], officialPortal: '通过戴尔官网（dell.com）或拨打 400-886-8616 核实官方维修' },
  { name: '惠普中国', category: '运营商与科技', number: '4006103888', aliases: ['惠普', 'hp'], domains: ['hp.com'], domainHints: ['hp'], officialPortal: '通过惠普官网（hp.com）或拨打 400-610-3888 预约官方售后' },
  { name: '华硕中国', category: '运营商与科技', number: '4006006655', aliases: ['华硕', 'asus'], domains: ['asus.com.cn', 'asus.com'], domainHints: ['asus'], officialPortal: '通过华硕官网（asus.com.cn）或拨打 400-600-6655 核实售后' },
  { name: '索尼中国', category: '运营商与科技', number: '4008109000', aliases: ['索尼', 'sony'], domains: ['sony.com.cn', 'sony.com'], domainHints: ['sony'], officialPortal: '通过索尼中国官网或拨打 400-810-9000 预约官方售后' },
  { name: '海信官方客服', category: '运营商与科技', number: '4006111111', aliases: ['海信', 'hisense'], domains: ['hisense.com'], domainHints: ['hisense'], officialPortal: '通过「海信爱家」App 或拨打 4006-111-111 预约官方上门维修' },
  { name: 'TCL 官方客服', category: '运营商与科技', number: '4008123456', aliases: ['tcl', '王牌'], domains: ['tcl.com'], domainHints: ['tcl'], officialPortal: '通过 TCL 官方小程序或拨打 4008-123456 核实官方维修点' },
  { name: '方太官方客服', category: '运营商与科技', number: '952315', aliases: ['方太', 'fotile'], domains: ['fotile.com'], domainHints: ['fotile'], officialPortal: '通过方太官方公众号或拨打 952315 预约官方厨电维修，警惕山寨高价维修' },

  // ==================== 政务、领保、公用事业与反诈（31 家） ====================
  { name: '国家反诈中心预警劝阻专线', category: '政务与反诈', number: '96110', aliases: ['反诈中心', '反诈', '96110', '公安', '民警', '警官', '警察', '派出所'], domains: ['mps.gov.cn'], domainHints: ['mps', 'gongan', 'fanzha'], officialPortal: '公安机关绝不通过电话/视频办案，更无“安全账户”；遇疑直接拨打 96110 或 110 核实' },
  { name: '外交部全球领事保护热线', category: '政务与反诈', number: '12308', altNumbers: ['01012308', '1012308', '01065612308', '1065612308'], aliases: ['领馆', '大使馆', '总领馆', '领事馆', '外交部', '领事保护', '12308'], domains: ['mfa.gov.cn', 'cs.mfa.gov.cn'], domainHints: ['mfa', 'embassy', 'consulate'], officialPortal: '驻外使领馆绝不会电话通知“涉案/包裹被扣”并转接国内公检法；请直接拨打 +86-10-12308 核实' },
  { name: '工信部反诈预警短信', category: '政务与反诈', number: '12381', aliases: ['12381', '工信部'], domains: ['miit.gov.cn'], domainHints: ['miit'], officialPortal: '12381 仅发送涉诈预警提醒短信，绝不要求转账或点击链接填写银行卡信息' },
  { name: '国家医保服务热线', category: '政务与反诈', number: '12393', aliases: ['医保局', '医保', '医疗保障', '12393'], domains: ['nhsa.gov.cn', 'fuwu.nhsa.gov.cn'], domainHints: ['nhsa', 'yibao'], officialPortal: '打开「国家医保服务平台」官方 App 查账户状态，绝不点击短信里的“医保停用”链接' },
  { name: '人力资源和社会保障热线', category: '政务与反诈', number: '12333', aliases: ['社保', '人社', '养老金', '12333'], domains: ['mohrss.gov.cn'], domainHints: ['mohrss', 'shebao'], officialPortal: '通过「掌上 12333」官方 App 或当地政务小程序查询，警惕“社保卡异常/补贴领取”钓鱼页' },
  { name: '国家税务总局纳税服务热线', category: '政务与反诈', number: '12366', aliases: ['税务局', '税务', '个税', '退税', '12366'], domains: ['chinatax.gov.cn'], domainHints: ['chinatax', 'shuiwu'], officialPortal: '一切个税汇算与退税只在「个人所得税」官方 App 办理，绝不点陌生“人工退税”链接' },
  { name: '最高人民法院诉讼服务热线', category: '政务与反诈', number: '12368', aliases: ['12368', '法院', '人民法院', '诉讼服务'], domains: ['court.gov.cn'], domainHints: ['court', 'fayuan'], officialPortal: '法院传票与案件查询请通过「人民法院在线服务」小程序或拨打 12368 核实，绝不会电话要求转账' },
  { name: '检察服务热线', category: '政务与反诈', number: '12309', aliases: ['12309', '检察院', '最高检'], domains: ['12309.gov.cn', 'spp.gov.cn'], domainHints: ['12309', 'jiancha'], officialPortal: '通过 12309 中国检察网或拨打 12309 核实，检察机关绝不会让你把钱转入“安全账户”' },
  { name: '公共法律服务热线', category: '政务与反诈', number: '12348', aliases: ['12348', '司法局', '法律援助'], domains: ['12348.gov.cn', 'moj.gov.cn'], domainHints: ['12348'], officialPortal: '通过中国法律服务网（12348.gov.cn）或拨打 12348 咨询核实' },
  { name: '国家移民管理局服务热线', category: '政务与反诈', number: '12367', aliases: ['出入境', '移民局', '护照', '签证', '12367'], domains: ['nia.gov.cn'], domainHints: ['nia'], officialPortal: '出入境证件与签证状态请通过「移民局 12367」App/小程序或拨打 12367 核实' },
  { name: '海关服务热线', category: '政务与反诈', number: '12360', aliases: ['海关', '海关总署', '12360'], domains: ['customs.gov.cn'], domainHints: ['customs', 'haiguan'], officialPortal: '进出境物品税款只在官方渠道缴纳，警惕冒充海关以“包裹涉违禁品”要求私下转账' },
  { name: '住房公积金服务热线', category: '政务与反诈', number: '12329', aliases: ['公积金', '住房公积金', '12329'], domains: ['mohurd.gov.cn'], domainHints: ['gongjijin'], officialPortal: '公积金提取请通过「全国住房公积金」小程序或当地官方 App，勿轻信“代提公积金”中介' },
  { name: '银行保险消费者投诉维权热线', category: '政务与反诈', number: '12378', aliases: ['12378', '银保监', '金融监管', '征信'], domains: ['nfra.gov.cn', 'pbccrc.org.cn'], domainHints: ['nfra', 'zhengxin'], officialPortal: '个人征信无法“花钱洗白或注销”，请通过中国人民银行征信中心或拨打 12378 核实' },
  { name: '市场监管投诉举报热线', category: '政务与反诈', number: '12315', aliases: ['12315', '市场监管', '消协'], domains: ['12315.cn', 'samr.gov.cn'], domainHints: ['12315'], officialPortal: '通过全国 12315 官网/小程序办理，或拨打 12315' },
  { name: '邮政业消费者申诉热线', category: '政务与反诈', number: '12305', aliases: ['12305', '邮政局'], domains: ['spb.gov.cn'], domainHints: ['spb'], officialPortal: '快递纠纷申诉可拨打 12305 或访问国家邮政局申诉网站' },
  { name: '交通运输服务监督热线', category: '政务与反诈', number: '12328', aliases: ['12328', '交通局', 'etc'], domains: ['mot.gov.cn'], domainHints: ['mot'], officialPortal: '警惕“ETC 禁用/认证过期”钓鱼短信，请通过发卡银行或 ETC 官方小程序核实' },
  { name: '政务服务便民热线', category: '政务与反诈', number: '12345', aliases: ['12345', '市民热线', '政务服务'], domains: ['gov.cn'], domainHints: ['12345'], officialPortal: '直接拨打当地 12345 或通过「国家政务服务平台」小程序咨询核实' },
  { name: '公共卫生公益热线', category: '政务与反诈', number: '12320', aliases: ['12320', '卫健委', '疾控'], domains: ['nhc.gov.cn'], domainHints: ['12320'], officialPortal: '卫生健康与接种查询请通过当地官方平台或拨打 12320' },
  { name: '妇女维权公益服务热线', category: '政务与反诈', number: '12338', aliases: ['12338', '妇联', '妇女维权'], domains: ['women.org.cn'], domainHints: ['12338'], officialPortal: '妇女儿童维权咨询请直接拨打 12338' },
  { name: '生态环境投诉举报热线', category: '政务与反诈', number: '12369', aliases: ['12369', '环保局', '生态环境'], domains: ['mee.gov.cn'], domainHints: ['12369'], officialPortal: '生态环境投诉举报请拨打 12369 或 12345' },
  { name: '知识产权维权援助热线', category: '政务与反诈', number: '12330', aliases: ['12330', '知识产权', '专利局'], domains: ['cnipa.gov.cn'], domainHints: ['cnipa'], officialPortal: '商标专利续费请通过国家知识产权局官网核实，警惕仿冒“商标到期催缴”函件' },
  { name: '安全生产举报投诉热线', category: '政务与反诈', number: '12350', aliases: ['12350', '应急管理', '安全生产'], domains: ['mem.gov.cn'], domainHints: ['12350'], officialPortal: '安全生产隐患举报请拨打 12350' },
  { name: '文化旅游服务热线', category: '政务与反诈', number: '12301', aliases: ['12301', '文旅局', '旅游投诉'], domains: ['mct.gov.cn'], domainHints: ['12301'], officialPortal: '文旅投诉与景区咨询请拨打 12301 或 12345' },
  { name: '水上搜救报警电话', category: '政务与反诈', number: '12395', aliases: ['12395', '海事局', '水上搜救'], domains: ['msa.gov.cn'], domainHints: ['12395'], officialPortal: '水上遇险报警请直接拨打 12395' },
  { name: '国家电网 / 南方电网', category: '政务与反诈', number: '95598', aliases: ['国家电网', '南方电网', '电网', '供电局'], domains: ['sgcc.com.cn', 'csg.cn'], domainHints: ['sgcc', '95598'], officialPortal: '电费欠费与退费请通过「网上国网 / 南网在线」官方 App 或拨打 95598 核实，警惕“电费充值折扣”诈骗' },
  { name: '中国石油', category: '政务与反诈', number: '956100', aliases: ['中国石油', '中石油', '昆仑加油卡'], domains: ['cnpc.com.cn', 'petrochina.com.cn'], domainHints: ['petrochina', 'cnpc'], officialPortal: '加油卡充值请通过「中油好客e站」官方 App 或拨打 956100，警惕低价代充油卡诈骗' },
  { name: '中国石化', category: '政务与反诈', number: '95105888', altNumbers: ['95105988'], aliases: ['中国石化', '中石化', '易捷加油'], domains: ['sinopec.com'], domainHints: ['sinopec'], officialPortal: '加油卡充值请通过「易捷加油」官方 App 或拨打 95105888 核实' },
  { name: '中国燃气', category: '政务与反诈', number: '95007', aliases: ['中国燃气', '中燃', '燃气公司'], domains: ['chinagasholdings.com'], domainHints: ['95007'], officialPortal: '燃气费缴纳与安检请通过官方公众号或拨打 95007 核实，警惕冒充上门换阀收费' },
  { name: '证监会投资者服务热线', category: '政务与反诈', number: '12386', aliases: ['12386', '证监会', '证券投诉'], domains: ['csrc.gov.cn'], domainHints: ['csrc', '12386'], officialPortal: '核实证券期货机构资质请访问中国证监会官网（csrc.gov.cn）或拨打 12386' },
  { name: '纪检监察机关举报电话', category: '政务与反诈', number: '12388', aliases: ['12388', '纪委', '监委'], domains: ['12388.gov.cn'], domainHints: ['12388'], officialPortal: '纪检监察举报请通过 12388 官网或直接拨打 12388' },
  { name: '教育部国家学生资助热线', category: '政务与反诈', number: '01066097980', altNumbers: ['01066096590'], aliases: ['助学贷款', '助学金', '学生资助', '教育部资助'], domains: ['xszz.cee.edu.cn', 'moe.gov.cn'], domainHints: ['xszz'], officialPortal: '高校助学金与助学贷款绝不会要求先交“手续费/保证金”或屏幕共享，请向学校资助中心或拨打 010-66097980 核实' }
]

export interface Finding {
  level: Level | '官方'
  title: string
  detail: string
  advice: string
  category?: string
  evidence?: string
}

function stripInvisible(text: string): string {
  return text.normalize('NFKC').replace(/[\u200B-\u200D\uFEFF]/g, '')
}

function clean(text: string): string {
  return stripInvisible(text).toLowerCase().replace(/\s/g, '')
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function contactHasNumber(c: Contact, digits: string): boolean {
  return c.number === digits || Boolean(c.altNumbers?.includes(digits))
}

export function findContactByNumber(input: string): Contact | null {
  const raw = stripInvisible(input).replace(/[\s\-()（）]/g, '')
  if (!raw) return null
  if (/^(?:\+|00)/.test(raw) && !/^(?:\+86|0086)/.test(raw)) return null
  const digits = raw.replace(/^(?:\+86|0086)/, '').replace(/\D/g, '')
  if (!digits) return null
  return contacts.find(c => contactHasNumber(c, digits)) ?? null
}

// 从“对方自称”里找出最匹配的官方机构：
// 1. 纯英文/数字缩写强制词边界，杜绝 admin 误中 mi、transfer 误中 sf、sketch 误中 etc、airbnb 误中 bob
// 2. 匹配多个候选时取“最长命中别名”优先（如「京东物流」优先于「京东」，「广发证券」优先于「广发」，「中国太平洋保险」优先于「中国太平」）
export function findContact(claimed: string): Contact | null {
  const normLower = stripInvisible(claimed).toLowerCase().trim()
  const compact = normLower.replace(/\s+/g, '')
  if (!compact) return null

  let best: Contact | null = null
  let bestScore = -1

  for (const c of contacts) {
    const terms = [c.name, ...c.aliases]
    for (const term of terms) {
      const tNorm = stripInvisible(term).toLowerCase().trim()
      const tCompact = tNorm.replace(/\s+/g, '')
      if (!tCompact) continue

      let matched = false
      if (/^[a-z0-9.\-]+$/.test(tCompact)) {
        matched = new RegExp(`(?<![a-z0-9])${escapeRegExp(tNorm)}(?![a-z0-9])`).test(normLower)
      } else {
        matched = compact.includes(tCompact)
      }
      if (!matched) continue

      const exactBonus = compact === tCompact ? 100 : 0
      const score = exactBonus + tCompact.length
      if (score > bestScore) {
        bestScore = score
        best = c
      }
    }
  }
  return best
}

// 号码规则：按顺序判断，先命中的先返回
export function checkNumber(input: string, claimed: string): Finding | null {
  const normalized = stripInvisible(input).trim()
  const raw = normalized.replace(/[\s\-()（）]/g, '')
  if (!raw) return null
  const digits = raw.replace(/^(?:\+86|0086)/, '').replace(/\D/g, '')
  const claimedContact = findContact(claimed)

  // 1. 境外号码：+ 或 00 开头，但不是 +86 / 0086
  if (/^(?:\+|00)/.test(raw) && !/^(?:\+86|0086)/.test(raw)) {
    return {
      level: '高', title: '境外号码', category: '号码规则', evidence: normalized,
      detail: `这是从境外打来的号码。国内银行、平台、快递和公检法的客服都不会用境外号码联系你${claimed ? `，自称「${claimed}」却用境外号码，基本可以判断是冒充` : ''}。`,
      advice: '直接挂断，不要回拨。很多手机可以开启“拦截境外来电”。'
    }
  }

  // 1.5 紧急报警短号（110/119/120/122）：警方绝不会用 110 外呼办案或要求转账
  if (/^(?:110|119|120|122)$/.test(digits)) {
    return {
      level: digits === '110' ? '高' : '官方',
      title: digits === '110' ? '110 仅接警，不会外呼办案' : `公共紧急短号：${digits}`,
      category: '号码规则',
      evidence: digits,
      detail: digits === '110'
        ? '110 是公安报警接警台，不会主动外呼通知你“涉案、通缉、转入安全账户”。如果来电显示 110 却要求你配合调查或转账，高度疑似改号软件伪造。'
        : `${digits} 是公开紧急救助短号，正规救助热线不会向你索要银行卡密码或短信验证码。`,
      advice: '立即挂断；如需核实涉案情况，自己主动拨打 96110 或 110 询问。'
    }
  }

  const exact = contacts.find(c => contactHasNumber(c, digits))
  // 2. 自称某机构，但号码是另一家的
  if (claimedContact && exact && exact !== claimedContact) {
    return {
      level: '高', title: `号码不属于${claimedContact.name}`, category: '号码规则', evidence: `${digits} ≠ ${claimedContact.number}`,
      detail: `这个号码是${exact.name}的官方号码，而${claimedContact.name}的官方号码是 ${claimedContact.number}。身份和号码对不上。`,
      advice: `需要联系${claimedContact.name}时，自己拨 ${claimedContact.number}，或从官方 App 里找客服。`
    }
  }
  // 3. 完全一致：号码是真的官方号码，但来电显示可以伪造
  if (exact) {
    return {
      level: '官方', title: `官方号码：${exact.name}`, category: '号码规则', evidence: digits === exact.number ? exact.number : `${normalized}（归属：${exact.number}）`,
      detail: `这是${exact.name}公开的官方服务号码。不过来电显示可以伪造，号码对得上不代表这通电话就是真的。`,
      advice: `稳妥的做法：先挂断，再自己拨 ${exact.number} 回去核实。官方客服不会让你转账到“安全账户”，也不会索要验证码。`
    }
  }
  // 4. 虚拟运营商号段：实名管理较松，诈骗使用比例高
  if (/^1(?:70|71|62|65|67)\d{8}$/.test(digits)) {
    return {
      level: '高', title: '虚拟运营商号段', category: '号码规则', evidence: digits,
      detail: '170、171、162、165、167 开头的是虚拟运营商号段，开卡和转手都比较容易，诈骗电话使用的比例很高。正规机构的客服不会用这类号码。',
      advice: '自称客服、警察或熟人用这类号码联系你时，先挂断，再用你原来存的联系方式核实。'
    }
  }
  // 5. 普通手机号自称官方
  if (/^1[3-9]\d{9}$/.test(digits)) {
    return {
      level: claimed ? '高' : '中', title: '个人手机号', category: '号码规则', evidence: digits,
      detail: `这是一个普通手机号。银行、支付平台、快递公司的客服不会用个人手机号联系你${claimed ? `，自称「${claimed}」却用手机号，要格外小心` : ''}。`,
      advice: '需要办业务的话，从机构官网、官方 App 或银行卡背面找客服号码，自己打过去。'
    }
  }

  // 6. 号码里藏着 5～7 位官方短号，但前后加了区号或额外数字（如 010-95588、9558801、1069095588）：
  // 严格限定真实区号/前后缀模式，避免 106812345678 / 021-51234567 巧合包含 12345 造成误报
  const isSpoofedShort = (c: Contact): boolean => {
    const n = c.number
    if (n.length < 5 || n.length > 7) return false
    if (!digits.includes(n) || digits === n) return false
    // 106 短信通道：仅当末尾精确落在该机构的 95/96 号码上，或精确命中对方自称机构号码时才按“仿冒短号”报高危
    if (digits.startsWith('106')) {
      return (digits.endsWith(n) && /^9[56]/.test(n)) || (claimedContact === c && digits.endsWith(n))
    }
    // 真实中国区号（010 / 02x / 0[3-9]xx）紧接官方短号（如 010-95588、021-95555、0571-95188）
    if (new RegExp(`^0(?:10|2\\d|[3-9]\\d{2})${n}$`).test(digits)) return true
    // 非 0 开头的 1~4 位混淆前缀 + 官方短号（如 8895588）
    if (new RegExp(`^[1-9]\\d{0,3}${n}$`).test(digits)) return true
    // 官方短号 + 1~5 位后缀（如 9558801、95588888）
    if (new RegExp(`^${n}\\d{1,5}$`).test(digits)) return true
    // 真实区号 + 95/96 机构短号 + 1~3 位分机（如 010-9558801）
    if (/^9[56]/.test(n) && new RegExp(`^0(?:10|2\\d|[3-9]\\d{2})${n}\\d{1,3}$`).test(digits)) return true
    return false
  }
  const inside = (claimedContact && isSpoofedShort(claimedContact) ? claimedContact : null)
    ?? contacts
      .filter(isSpoofedShort)
      .sort((a, b) => b.number.length - a.number.length)[0]
  if (inside) {
    return {
      level: '高', title: `形似${inside.name}，但多了别的数字`, category: '号码规则', evidence: `${digits}（真号：${inside.number}）`,
      detail: `官方号码是 ${inside.number}，这个号码在它前后加了数字。诈骗电话常用这种办法让号码看起来眼熟。`,
      advice: `不要回拨这个号码。需要联系${inside.name}时，直接拨 ${inside.number}。`
    }
  }

  // 7. 106 开头：短信群发通道号，任何公司都能申请
  if (/^106\d{5,}$/.test(digits)) {
    return {
      level: '中', title: '短信群发通道号', category: '号码规则', evidence: digits,
      detail: '106 开头的是企业短信通道号，任何公司都能申请，用来群发通知和广告。号码本身不能证明发送方是谁。',
      advice: '短信里的链接不要点，到对应的官方 App 里查同一件事。'
    }
  }
  // 8. 400 / 800 / 1010：企业热线，任何企业都能申请
  if (/^(?:[48]00\d{7}|1010\d{4})$/.test(digits)) {
    return {
      level: '中', title: '400 / 800 / 1010 企业热线', category: '号码规则', evidence: digits,
      detail: `400、800 和 1010 属于企业热线号段，未在官方名录中匹配到该号码${claimedContact ? `。${claimedContact.name}的官方号码是 ${claimedContact.number}` : ''}，号码本身不能证明对方身份。`,
      advice: '到机构官网或官方 App 里核对客服号码，自己打过去。'
    }
  }
  // 9. 95 / 96 开头的短号：形似全国服务号，但不在收录里
  if (/^9[56]\d{3,7}$/.test(digits)) {
    return {
      level: claimedContact ? '高' : '低', title: '形似全国服务号，但未收录', category: '号码规则', evidence: digits,
      detail: `95、96 开头的是全国统一服务号段，这里没有收录这个号码${claimedContact ? `，而${claimedContact.name}的官方号码是 ${claimedContact.number}` : ''}。`,
      advice: '到对方自称的那家机构官网或官方 App 里核对号码。'
    }
  }
  // 10. 地方固话
  if (/^0\d{9,11}$/.test(digits)) {
    return {
      level: '中', title: '地方固定电话', category: '号码规则', evidence: digits,
      detail: '这是一个地方座机号码。银行、平台的全国客服一般用 95 开头的统一号码，自称公检法的电话更要警惕：警方不会电话办案。',
      advice: '挂断后，自己查对应单位的官方电话打过去核实。'
    }
  }
  return {
    level: '中', title: '无法识别的号码格式', category: '号码规则', evidence: normalized,
    detail: '这个号码不符合常见的国内号码格式，可能是改号软件或网络电话打来的。',
    advice: '不要回拨，也不要按对方指引操作。'
  }
}

// ============================================================================
// 网址 / 官方邮箱确定性核验（本机解析主机名与官方根域名，零联网、防钓鱼）
// ============================================================================

const FREE_EMAIL_DOMAINS = new Set([
  'qq.com', 'foxmail.com', '163.com', '126.com', 'yeah.net', 'sina.com', 'sohu.com',
  'gmail.com', 'outlook.com', 'hotmail.com', 'live.com', 'icloud.com', 'yahoo.com', 'proton.me'
])
const SHORT_LINK_HOSTS = new Set([
  't.cn', 'dwz.cn', 'u.nu', 'bit.ly', 'tinyurl.com', 'url.cn', 'suo.im', 'mrw.so', 'v.douyin.com', 'c.tb.cn', '3.cn'
])
const RISKY_TLDS = /\.(?:xyz|top|vip|icu|cc|loan|buzz|click|work|club|shop|site|online|win|tk|ml|ga|cf|pw|cyou|cfd|sbs)$/i
const ORG_WORDS = /银行|证券|保险|公司|有限|集团|平台|官方|客服|中心|快递|物流|理赔|淘宝|天猫|京东|拼多多|支付宝|微信|抖音|小红书|快手|美团|携程|医保|社保|税务|公积金|海关|公安|警|检察|法院|政府|学校|领馆|使馆|移动|联通|电信|铁路|航空|电网/
const PHISH_SUFFIX = /^(?:verify|pay|vip|kf|service|claim|refund|login|safe|check|app|bank|gov|online|center|auth|id|cn|hk|express|air|cloud|card|mail|support|help|official|security|portal|web|\d+)/

function hostMatchesDomain(host: string, domain: string): boolean {
  return host === domain || host.endsWith('.' + domain)
}

function findOfficialByHost(host: string, claimedContact: Contact | null): Contact | null {
  // 1. 优先检查对方自称机构（避免父子域冲突，如 chinatax.gov.cn vs gov.cn）
  if (claimedContact && claimedContact.domains.some(d => hostMatchesDomain(host, d))) {
    return claimedContact
  }
  // 2. 按命中官方根域名最长优先（确保 customs.gov.cn 匹配海关，而不是 12345 的 gov.cn）
  let best: Contact | null = null
  let bestLen = -1
  for (const c of contacts) {
    for (const d of c.domains) {
      if (hostMatchesDomain(host, d) && d.length > bestLen) {
        bestLen = d.length
        best = c
      }
    }
  }
  return best
}

function hostSpoofsContact(host: string, c: Contact): boolean {
  const tokens = host.split(/[.-]+/).filter(Boolean)
  const hints: string[] = [...(c.domainHints ?? [])]
  if (c.number.length >= 5 && c.number.length <= 7 && c.number !== '12345') {
    hints.push(c.number)
  }
  return hints.some(rawHint => {
    const h = rawHint.toLowerCase()
    if (!h) return false
    if (h.length >= 5) {
      return host.includes(h)
    }
    if (h.length === 4) {
      if (tokens.includes(h)) return true
      return tokens.some(t => t.startsWith(h) && PHISH_SUFFIX.test(t.slice(h.length)))
    }
    if (h.length >= 2) {
      if (tokens.includes(h)) return true
      return tokens.some(t => t.startsWith(h) && PHISH_SUFFIX.test(t.slice(h.length)))
    }
    return false
  })
}

export function findContactBySite(input: string, claimed = ''): Contact | null {
  const cleaned = stripInvisible(input)
    .trim()
    .replace(/^mailto:/i, '')
    .replace(/^[【\[(<《「"']+/, '')
    .replace(/[，。；！？、）】》」"'.,;!?]+$/, '')
  if (!cleaned) return null
  let host = ''
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleaned) && !/^https?:\/\//i.test(cleaned)) {
    host = cleaned.split('@')[1].toLowerCase().replace(/\.+$/, '')
    if (FREE_EMAIL_DOMAINS.has(host)) return null
  } else {
    const candidate = /^[a-z]+:\/\//i.test(cleaned) ? cleaned : 'https://' + cleaned
    try {
      host = new URL(candidate).hostname.toLowerCase().replace(/\.+$/, '')
    } catch {
      return null
    }
  }
  if (!host || !host.includes('.')) return null
  const claimedContact = findContact(claimed)
  return findOfficialByHost(host, claimedContact) ?? contacts.find(c => hostSpoofsContact(host, c)) ?? null
}

export function checkSiteOrEmail(input: string, claimed: string): Finding | null {
  const raw = stripInvisible(input)
    .trim()
    .replace(/^mailto:/i, '')
    .replace(/^[【\[(<《「"']+/, '')
    .replace(/[，。；！？、）】》」"'.,;!?]+$/, '')
  if (!raw) return null
  const claimedContact = findContact(claimed)

  const isEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(raw) && !/^https?:\/\//i.test(raw)
  let host = ''
  let hasAtTrick = false
  let nonStandardPort = ''

  if (isEmail) {
    host = raw.split('@')[1].toLowerCase().replace(/\.+$/, '')
  } else {
    const candidate = /^[a-z]+:\/\//i.test(raw) ? raw : 'https://' + raw
    try {
      const parsed = new URL(candidate)
      host = parsed.hostname.toLowerCase().replace(/\.+$/, '')
      hasAtTrick = Boolean(parsed.username || parsed.password)
      if (parsed.port && parsed.port !== '80' && parsed.port !== '443') nonStandardPort = parsed.port
    } catch {
      return {
        level: '中', title: '无法解析的网址或邮箱格式', category: '网址与邮箱', evidence: raw,
        detail: '这段输入不符合标准的网址或邮箱格式，可能包含特殊伪装字符或复制不完整。',
        advice: '不要直接打开对方发来的链接，请手动从应用商店下载的官方 App 里进入。'
      }
    }
  }

  // IPv6 字面量（如 http://[::1]/ 或 http://[2400:...]/）
  if (host.startsWith('[') && host.endsWith(']')) {
    return {
      level: '高', title: '纯 IP 地址链接（无正规域名）', category: '网址与邮箱', evidence: host,
      detail: `正规银行、平台与政务机构不会用纯 IP 地址（${host}）提供登录、理赔或认证页面，这类地址高度常见于临时搭建的诈骗钓鱼站。`,
      advice: '立即停止访问，切勿在该页面填写银行卡号、密码或验证码。'
    }
  }

  if (!host || !host.includes('.')) {
    return {
      level: '中', title: '主机名不完整', category: '网址与邮箱', evidence: raw,
      detail: '没有提取出有效域名。',
      advice: '请勿点击陌生链接，通过官方 App 独立核实。'
    }
  }

  if (hasAtTrick) {
    return {
      level: '高', title: '网址含 @ 视觉伪装', category: '网址与邮箱', evidence: `真实访问主机：${host}`,
      detail: `这条链接利用“@ 前面写官方域名、后面藏真实服务器”的手法混淆视听，实际访问的主机是「${host}」。`,
      advice: '这是典型的钓鱼网址手法，绝对不要点开或输入账号密码。'
    }
  }

  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(host)) {
    return {
      level: '高', title: '纯 IP 地址链接（无正规域名）', category: '网址与邮箱', evidence: host,
      detail: `正规银行、平台与政务机构不会用纯 IP 地址（${host}）提供登录、理赔或认证页面，这类地址高度常见于临时搭建的诈骗钓鱼站。`,
      advice: '立即停止访问，切勿在该页面填写银行卡号、密码或验证码。'
    }
  }
  if (host.includes('xn--')) {
    return {
      level: '高', title: '含特殊编码字符（疑似同形字仿冒域名）', category: '网址与邮箱', evidence: host,
      detail: `该域名包含 Punycode 编码（${host}），常被用于拿形似字母伪装知名官网。`,
      advice: '切勿访问，请手动从官方 App 进入。'
    }
  }

  if (isEmail && FREE_EMAIL_DOMAINS.has(host)) {
    const isOrg = Boolean(claimedContact || ORG_WORDS.test(claimed))
    return {
      level: isOrg ? '高' : '中',
      title: isOrg ? '自称机构，却使用个人免费邮箱' : '个人免费邮箱（非机构企业邮箱）',
      category: '网址与邮箱',
      evidence: raw,
      detail: isOrg
        ? `对方自称「${claimed || claimedContact?.name}」，却使用人人都能免费注册的个人邮箱（@${host}）。正规银行、平台、公检法与学校不会用个人邮箱发送官方认证或收款通知。`
        : `「@${host}」属于公开免费邮箱，无法证明发送者的机构身份。`,
      advice: claimedContact
        ? `如需核实，请直接通过${claimedContact.name}官网（${claimedContact.domains[0]}）或拨打 ${claimedContact.number}。`
        : '涉及大额转账、合同或身份证明时，切勿仅凭个人邮箱轻信对方身份。'
    }
  }

  if (!isEmail && SHORT_LINK_HOSTS.has(host)) {
    return {
      level: '高', title: '隐藏真实去向的短链接', category: '网址与邮箱', evidence: host,
      detail: `「${host}」是短链接服务，点击前看不到真正要跳转的网站。银行、政务、快递客服不会用短链接让你填写账号密码或下载“安全 App”。`,
      advice: '不要点击短链接，直接打开对应官方 App 核查同一件事。'
    }
  }

  const matchedOrg = findOfficialByHost(host, claimedContact)
  if (matchedOrg) {
    if (claimedContact && matchedOrg !== claimedContact) {
      return {
        level: '高',
        title: `${isEmail ? '邮箱' : '网址'}不属于${claimedContact.name}`,
        category: '网址与邮箱',
        evidence: `${host}（归属：${matchedOrg.name}）`,
        detail: `域名「${host}」属于${matchedOrg.name}，但对方自称「${claimed}」（官方域名应为 ${claimedContact.domains.join(' / ')}）。身份与渠道自相矛盾。`,
        advice: `请停止操作，直接访问 ${claimedContact.domains[0]} 或官方 App 核实。`
      }
    }
    return {
      level: '官方',
      title: `匹配官方主域名：${matchedOrg.name}`,
      category: '网址与邮箱',
      evidence: host,
      detail: `主机名「${host}」属于${matchedOrg.name}公开的官方主域名范围（${matchedOrg.domains.join(' / ')}）。注意：邮件发件人地址可能被伪造，短信里的跳转也可能做手脚。`,
      advice: `稳妥做法：不要点聊天里的链接，自己打开手机里原有的${matchedOrg.name}官方 App 或手动输入 ${matchedOrg.domains[0]} 核实。`
    }
  }

  const spoofed = (claimedContact && hostSpoofsContact(host, claimedContact) ? claimedContact : null)
    ?? contacts.find(c => hostSpoofsContact(host, c))
  if (spoofed) {
    return {
      level: '高',
      title: `高度疑似仿冒「${spoofed.name}」的钓鱼${isEmail ? '邮箱' : '域名'}`,
      category: '网址与邮箱',
      evidence: `${host}（真官网：${spoofed.domains[0]}）`,
      detail: `该域名「${host}」故意夹带了「${spoofed.name}」的特征字符，但真正的主域名并不是官方的「${spoofed.domains.join(' / ')}」。这是最常见的钓鱼站伪装方式。`,
      advice: `绝对不要打开或填写任何信息！正规渠道请认准 ${spoofed.domains[0]} 或拨打 ${spoofed.number}。`
    }
  }

  if (claimedContact) {
    return {
      level: '高',
      title: `域名与${claimedContact.name}官方域名不符`,
      category: '网址与邮箱',
      evidence: `${host} ≠ ${claimedContact.domains[0]}`,
      detail: `对方自称「${claimed}」，但给出的${isEmail ? '邮箱' : '网址'}主域名是「${host}」，与${claimedContact.name}公开官方域名（${claimedContact.domains.join(' / ')}）完全不一致。`,
      advice: `切勿在该页面登录、下载软件或输入验证码，请改用${claimedContact.officialPortal}。`
    }
  }

  if (RISKY_TLDS.test(host)) {
    return {
      level: '高',
      title: '使用高危非常规后缀的陌生域名',
      category: '网址与邮箱',
      evidence: host,
      detail: `域名「${host}」使用廉价或非常规顶级后缀，正规国内金融机构、电商平台和政务网站极少使用这类后缀，常被用于批量搭建诈骗网页。`,
      advice: '切勿在页面中提交身份证、银行卡或验证码，也不要下载其中提供的安装包。'
    }
  }

  if (nonStandardPort) {
    return {
      level: '高',
      title: `陌生域名附带非常规端口（:${nonStandardPort}）`,
      category: '网址与邮箱',
      evidence: `${host}:${nonStandardPort}`,
      detail: `这条链接指向未收录域名「${host}」的非常规端口 :${nonStandardPort}，常见于临时架设的涉诈网页或涉毒安装包下载服务。`,
      advice: '请勿访问或下载任何文件，改用官方 App 核实。'
    }
  }

  return {
    level: '中',
    title: `未收录的陌生域名（${host}）`,
    category: '网址与邮箱',
    evidence: host,
    detail: `真实主域名为「${host}」，不在本工具收录的主流官方名录中。陌生域名无法证明发送方身份，请勿轻信页面上的“官方徽章”或“红头公文”。`,
    advice: '若对方声称代表某机构办理理赔、解冻、退费或认证，请退出此页面，自行搜索官方渠道核实。'
  }
}

// ============================================================================
// 常被诈骗利用的软件库
// ============================================================================

export type AppKind = '远程控制' | '屏幕共享' | '转移聊天' | '官方反诈'

const APP_PRIORITY: Record<AppKind, number> = { '远程控制': 0, '屏幕共享': 1, '转移聊天': 2, '官方反诈': 3 }

const apps: { name: string, kind: AppKind, aliases: string[] }[] = [
  { name: '向日葵远程控制', kind: '远程控制', aliases: ['向日葵', 'sunlogin'] },
  { name: 'ToDesk', kind: '远程控制', aliases: ['todesk'] },
  { name: 'TeamViewer', kind: '远程控制', aliases: ['teamviewer'] },
  { name: 'AnyDesk', kind: '远程控制', aliases: ['anydesk'] },
  { name: 'RustDesk', kind: '远程控制', aliases: ['rustdesk'] },
  { name: 'AirDroid 远程控制', kind: '远程控制', aliases: ['airdroid'] },
  { name: 'Splashtop', kind: '远程控制', aliases: ['splashtop'] },
  { name: 'Parsec', kind: '远程控制', aliases: ['parsec'] },
  { name: 'QQ 远程协助', kind: '远程控制', aliases: ['qq远程', 'qq远程协助'] },
  { name: 'Windows 快速助手', kind: '远程控制', aliases: ['快速助手', 'quickassist'] },
  { name: 'Chrome 远程桌面', kind: '远程控制', aliases: ['chrome远程', 'chrome远程桌面'] },
  { name: '银联会议 / 假会议软件', kind: '远程控制', aliases: ['银联会议', '中银会议', '抖音会议', '微信会议', '航旅会议', '云服务', '云视听'] },
  { name: '腾讯会议', kind: '屏幕共享', aliases: ['腾讯会议', 'voov'] },
  { name: '钉钉', kind: '屏幕共享', aliases: ['钉钉', 'dingtalk'] },
  { name: '飞书', kind: '屏幕共享', aliases: ['飞书', 'lark', 'feishu'] },
  { name: 'Zoom', kind: '屏幕共享', aliases: ['zoom'] },
  { name: '华为云会议', kind: '屏幕共享', aliases: ['华为云会议', 'welink'] },
  { name: '全时云会议', kind: '屏幕共享', aliases: ['全时云会议', '全时会议'] },
  { name: '小鱼易连', kind: '屏幕共享', aliases: ['小鱼易连'] },
  { name: '乐播投屏', kind: '屏幕共享', aliases: ['乐播投屏'] },
  { name: 'Telegram（电报）', kind: '转移聊天', aliases: ['telegram', '电报', '纸飞机'] },
  { name: '蝙蝠聊天', kind: '转移聊天', aliases: ['蝙蝠'] },
  { name: 'Potato Chat（土豆）', kind: '转移聊天', aliases: ['potato', '土豆聊天'] },
  { name: 'WhatsApp', kind: '转移聊天', aliases: ['whatsapp'] },
  { name: 'LINE', kind: '转移聊天', aliases: ['line'] },
  { name: 'Signal', kind: '转移聊天', aliases: ['signal'] },
  { name: 'Skype', kind: '转移聊天', aliases: ['skype'] },
  { name: '连信 / 默往 / 丝瓜等小众聊天', kind: '转移聊天', aliases: ['连信', '默往', '丝瓜聊天', '泡泡聊天', '微脉圈'] },
  { name: '国家反诈中心', kind: '官方反诈', aliases: ['国家反诈', '反诈中心'] }
]

const appNotes: Record<AppKind, Finding> = {
  '远程控制': {
    level: '高', title: '', category: '高危软件',
    detail: '装上并把识别码、验证码告诉对方后，对方能直接操作你的手机或电脑：打开支付软件、看验证码、替你转账。',
    advice: '自称客服、警察、贷款或退款人员让你装的，立刻停止。已经装了就断网、卸载，再用另一台设备修改支付密码。'
  },
  '屏幕共享': {
    level: '高', title: '', category: '高危软件',
    detail: '这本身是正常的会议软件。但开启屏幕共享后，你屏幕上的银行卡号、余额、短信验证码，对方都能实时看到。',
    advice: '正规客服、警察不会要求你进会议、开屏幕共享来处理业务。已经共享了就马上结束，并修改相关密码。'
  },
  '转移聊天': {
    level: '高', title: '', category: '高危软件',
    detail: '这类软件本身不违法，但聊天记录难以追查。骗子常以“更安全”“内部渠道”为由，把人从原平台拉到这里继续骗。',
    advice: '原平台认识的人突然要求换到这类软件聊天，尤其谈到投资、兼职、转账时，基本可以判断是诈骗。'
  },
  '官方反诈': {
    level: '官方', title: '', category: '软件核验',
    detail: '这是公安部推出的官方反诈应用，可以举报可疑号码、网址，也会对诈骗来电做预警。',
    advice: '请从手机自带的应用商店下载，不要点陌生人发来的下载链接或二维码。'
  }
}

export function mentionedApps(text: string): { name: string, kind: AppKind }[] {
  const q = stripInvisible(text).toLowerCase()
  return apps
    .filter(app => app.aliases.some(a =>
      /^[a-z0-9]+$/.test(a) ? new RegExp(`(?<![a-z0-9])${escapeRegExp(a)}(?![a-z0-9])`).test(q) : q.includes(a)
    ))
    .sort((a, b) => APP_PRIORITY[a.kind] - APP_PRIORITY[b.kind])
}

export function checkApp(input: string): Finding[] {
  const normalized = stripInvisible(input).trim()
  const q = clean(normalized)
  if (!q) return []

  // 1. 精确命中软件名或别名
  const exact = apps.filter(app => clean(app.name) === q || app.aliases.includes(q))
  // 2. 文本内包含多个或带前后缀的软件名（如「下载向日葵」「腾讯会议App」「向日葵、腾讯会议」），严格遵守英文词边界，避免 online 误中 LINE
  let found: { name: string, kind: AppKind }[] = exact
  if (!found.length) {
    found = mentionedApps(normalized)
  }
  if (!found.length && /^\p{Script=Han}{2,}$/u.test(q)) {
    found = apps.filter(app => clean(app.name).includes(q) || app.aliases.some(alias => alias.includes(q)))
  }

  if (!found.length) {
    return [{
      level: '中', title: '没有收录这个软件', category: '软件核验', evidence: normalized,
      detail: '查不到不代表它安全。如果是刚认识的人、自称客服或警察的人让你装，并且装完要你开权限、共享屏幕或转账，就先别装。',
      advice: '真要安装软件，只从手机自带的应用商店下载，不要点对方发来的链接或二维码。'
    }]
  }
  return found.map(app => ({ ...appNotes[app.kind], title: `${app.name}（${app.kind}）`, evidence: normalized }))
}

// ============================================================================
// 本机一键智能线索拆解器（粘贴整段可疑短信/聊天文本 → 自动提取结构化字段）
// ============================================================================

export interface ExtractedClues {
  claimed: string
  number: string
  app: string
  site: string
  payee: string
  account: string
  bank: string
  hitCount: number
}

export function extractCluesFromText(raw: string): ExtractedClues {
  const text = stripInvisible(raw).trim()
  const out: ExtractedClues = { claimed: '', number: '', app: '', site: '', payee: '', account: '', bank: '', hitCount: 0 }
  if (!text) return out

  // 1. 先提取银行卡号（13～19 位，避免误截 20+ 位运单/订单号），再从文本中剔除，防止干扰电话提取
  const cardMatch = text.match(/(?<!\d)(?:62|4\d|5[1-5])\d(?:[\s-]?\d){12,17}(?!\d)/)
  if (cardMatch) {
    const onlyDigits = cardMatch[0].replace(/\D/g, '')
    if (onlyDigits.length >= 13 && onlyDigits.length <= 19) {
      out.account = cardMatch[0].trim()
    }
  }
  const withoutCard = out.account ? text.replace(out.account, ' ') : text

  // 2. 提取网址或邮箱，然后从文本中剔除，避免 https://95588-vip.cn 里的数字被当成来电号码！
  const emailMatch = withoutCard.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/)
  const urlMatch = withoutCard.match(
    /https?:\/\/[^\s，。；！？、）)》」"']+|(?<![\d.])(?:\d{1,3}\.){3}\d{1,3}(?::\d{2,5})?(?:\/[^\s，。；！？、）)》」"']*)|(?<![@\w])(?:www\.)?(?:[a-z0-9-]+\.)+(?:com\.cn|gov\.cn|net\.cn|org\.cn|edu\.cn|com\.hk|edu\.au|gov\.au|co\.uk|com|cn|net|org|xyz|top|vip|cc|icu|site|online|shop|club|work|click|me|ly|nu|im|so|io|app|pw|cyou|sbs|cfd|loan|buzz)(?:\/[^\s，。；！？、）)》」"']*)?/i
  )
  if (urlMatch) out.site = urlMatch[0].replace(/[，。；！？、）】》」"'.,;!?]+$/, '').trim()
  else if (emailMatch) out.site = emailMatch[0].trim()

  let withoutSite = withoutCard
  if (urlMatch) withoutSite = withoutSite.replace(urlMatch[0], ' ')
  if (emailMatch) withoutSite = withoutSite.replace(emailMatch[0], ' ')

  // 3. 提取号码（支持境外 +xx/00xx、+86-10-12308、1010xxxx、各类 400/800 分段写法、手机号、106 通道、95/96 短号、123xx/100xx、地方座机）
  const numMatch = withoutSite.match(
    /(?<!\d)(?:\+|00)\d{1,3}[\s-]?\d[\d\s-]{4,14}\d(?!\d)|(?<!\d)1[3-9]\d[\s-]?\d{4}[\s-]?\d{4}(?!\d)|(?<!\d)(?:1010[\s-]?\d{4}|[48]00(?:[\s-]?\d){7}|106\d{5,14}|95\d{3,6}|96\d{3,5}|1[012]\d{3,4}|0\d{2,3}[\s-]?\d{5,8})(?!\d)/
  )
  if (numMatch) out.number = numMatch[0].trim()

  // 4. 提取软件（按高危优先级排序，最多合并 2 个；未收录的小众软件也从「下载/安装/通过「XXX」」中兜底提取）
  const foundApps = mentionedApps(withoutSite)
  if (foundApps.length) {
    out.app = foundApps.slice(0, 2).map(a => a.name.split('（')[0]).join('、')
  } else {
    const customApp = withoutSite.match(/(?:下载|安装|通过|登录|打开|使用)\s*[「《"“]([^」》"”\n]{2,16})[」》"”]/)
    if (customApp) out.app = customApp[1].trim()
  }

  // 5. 提取对方自称身份
  const headerMatch = text.match(/[【\[]([^【】\[\]\n]{2,18})[】\]]/)
  const selfMatch = withoutSite.match(/(?:自称|我是|这里是|发件人[：:\s]*)([\u4e00-\u9fa5A-Za-z0-9]{2,14}(?:客服|专员|民警|警官|经理|中心|银行|快递|航空|证券|保险)?)/)
  if (headerMatch) out.claimed = headerMatch[1].trim()
  else if (selfMatch) out.claimed = selfMatch[1].trim()
  else {
    const known = findContact(withoutSite)
    if (known) out.claimed = known.name
  }

  // 6. 提取收款户名（截断紧跟在姓名后的「卡号/账号/开户行」等字段词）
  const payeeMatch = text.match(/(?:收款人|收款户名|户名|开户名|转给)[：:\s]*([\u4e00-\u9fa5·]{2,14})/)
  if (payeeMatch) {
    out.payee = payeeMatch[1].replace(/(?:卡号|账号|账户|银行|开户行|开户|的卡|名下).*$/, '').trim()
  }

  // 7. 提取声称开户行（优先抓紧跟在开户行/转至后的银行名；若未重复写且对方自称某银行，则在有卡号时自动沿用该银行）
  const bankMatch = text.match(/(?:开户行|开户银行|发卡行|转入|转至|所属银行)[：:\s]*(?:我行)?((?:中国)?(?:工商|建设|农业|中国|交通|招商|邮政储蓄|邮储|浦发|浦东发展|广发|广东发展|光大|兴业|中信|民生|华夏|平安|浙商|渤海|恒丰|微众|汇丰|渣打|东亚|恒生|[\u4e00-\u9fa5]{2,4})银行|工行|建行|农行|中行|交行|招行|邮储|浦发|广发|光大|兴业|中信|民生|华夏|平安|浙商|渤海|恒丰|微众|汇丰|渣打|东亚|恒生)/)
  if (bankMatch) {
    out.bank = bankMatch[1].trim()
  } else if (out.account && /银行|工行|建行|农行|中行|交行|招行|邮储/.test(out.claimed)) {
    out.bank = out.claimed.replace(/(?:客服|专员|中心|官方)$/, '').trim()
  }

  out.hitCount = [out.claimed, out.number, out.app, out.site, out.payee, out.account, out.bank].filter(Boolean).length
  return out
}
