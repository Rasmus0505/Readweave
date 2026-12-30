// Pages where the text belongs to someone's private life. They still change, but only with what runs on this device.
const hosts =
  /(?:^|\.)(?:mail|webmail|email|exmail|outlook|gmail|chat|im|messages?|messenger|teams|slack|discord|telegram|whatsapp|signal|weixin|wechat|wx\d*|dingtalk|feishu|larksuite|accounts?|passport|login|sso|auth|id|pay|wallet|alipay|paypal|stripe|wise|tenpay|unionpay|95516|[a-z]*bank[a-z]*|icbc|ccb|boc|abchina|cmbchina|bankcomm|spdb|citic|pingan|hospital|health|clinic|medical|patient|ehr|tax|chinatax|etax|12306|insurance|hr|payroll|drive|docs|notes?|calendar|intranet|oa|erp|crm|jira|confluence|vpn)\./i
const paths =
  /(?:^|[/#?&=_-])(?:inbox|mailbox|compose|messages?|chats?|dm|direct|account|billing|payment|checkout|orders?|wallet|bank|login|signin|sign-in|signup|register|password|security|settings|profile\/edit|medical|patient|payroll|contract|invoice)(?:$|[/#?&=_.-])/i
const titles =
  /收件箱|写邮件|邮箱|聊天|私信|我的订单|付款|支付|收银台|网上银行|个人网银|转账|账单|发票|病历|就诊|挂号|检验报告|体检报告|工资条|合同|身份验证|登录|注册|个人中心|账户|\b(?:inbox|sign in|log ?in|checkout|payment|invoice|medical record|bank account)\b/i
export function privateHost(host: string) {
  const name = host.toLowerCase().replace(/\.$/, '')
  return (
    !name.includes('.') ||
    /\.(?:local|lan|internal|intranet|corp|home|localhost|test)$/.test(name) ||
    /^\d+\.\d+\.\d+\.\d+$/.test(name) ||
    name.startsWith('[') ||
    hosts.test(name + '.')
  )
}
/** True when nothing on this page may leave the device or stay in the reading record. */
export function privateAddress(url: string, title = '', extra: string[] = []) {
  try {
    const { hostname, pathname, search, hash } = new URL(url)
    return (
      privateHost(hostname) ||
      extra.some((site) => site && (hostname === site || hostname.endsWith('.' + site))) ||
      paths.test(pathname + search + hash) ||
      titles.test(title)
    )
  } catch {
    return true
  }
}
