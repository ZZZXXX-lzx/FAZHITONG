/**
 * 服务模块统一配置
 * roles 字段说明：
 *   - 不写 roles：通用服务，所有角色（含未登录）可见
 *   - roles: ['USER']：仅普通用户可见
 *   - roles: ['LAWYER']：仅律师可见
 *   - roles: ['ENTERPRISE']：仅企业可见
 * 管理员(ADMIN)始终可见所有服务。
 * perm 字段：
 *   - 对应后端 permission.permission_code（后台"角色权限管理"可动态调整）；
 *   - 登录用户若加载到权限码，则按该码过滤对应模块是否显示。
 */
import {
  Document, ChatDotRound, Search, Notebook, DocumentChecked, Reading,
  User, Tools, ScaleToOriginal, OfficeBuilding, Connection, Umbrella,
  Postcard, EditPen, Calendar, Files, CircleCheck, Folder, Coin, UserFilled,
} from '@element-plus/icons-vue'

/** 通用服务（所有角色可见） */
export const commonServices = [
  { icon: Document, color: '#1a56db', bg: '#e8effc', title: '文书生成', desc: '按模板填写或起草，导出 Word 文档', path: '/documents', perm: 'DOCUMENT' },
  { icon: ChatDotRound, color: '#0d9488', bg: '#e0f4f1', title: '法律咨询', desc: '在线提问，查看智能答复或律师回复', path: '/consultation', perm: 'CONSULTATION' },
  { icon: Files, color: '#096756', bg: '#ddf3ed', title: '办案工作台', desc: '类案对比、证据目录、合同审阅和报告', path: '/studio' },
  { icon: Connection, color: '#0b7365', bg: '#e4f6f0', title: '团队办案', desc: '分派任务、复核结果、跟踪案件进度', path: '/studio?tab=board' },
  { icon: Search, color: '#087566', bg: '#e4f6f0', title: '案例追踪', desc: '跟进已保存检索中新入库的案例', path: '/case-watch', perm: 'CASE_SEARCH' },
  { icon: Search, color: '#2563eb', bg: '#e6edfe', title: '案例检索', desc: '按案由、法院与关键词检索案例', path: '/cases', perm: 'CASE_SEARCH' },
  { icon: Calendar, color: '#087564', bg: '#e4f3ee', title: '我的日程', desc: '安排会面、查看期限和导出日历', path: '/agenda', roles: ['USER', 'LAWYER', 'ENTERPRISE'] },
  { icon: Folder, color: '#09685b', bg: '#e6f3ed', title: '研究资料夹', desc: '归集案例、法规和条文批注', path: '/research', roles: ['USER', 'LAWYER', 'ENTERPRISE'] },
  { icon: Notebook, color: '#1a56db', bg: '#e8effc', title: '法律法规库', desc: '按名称、条文与效力层级查询', path: '/regulations', perm: 'REGULATION' },
  { icon: DocumentChecked, color: '#b45309', bg: '#fbf0dd', title: '合同模板', desc: '查找交易、租赁与用工合同范本', path: '/templates', perm: 'CONTRACT' },
  { icon: Reading, color: '#0e9f6e', bg: '#e2f6ec', title: '法律知识库', desc: '法律法规、法律常识、专业解读', path: '/knowledge', perm: 'KNOWLEDGE' },
  { icon: Connection, color: '#0891b2', bg: '#e0f2f7', title: '法律知识图谱', desc: '领域、法规、概念关联关系可视化', path: '/knowledge-graph', perm: 'KNOWLEDGE' },
  { icon: Tools, color: '#d97706', bg: '#fdf1dd', title: '法律工具箱', desc: '诉讼费、利息、工伤赔偿计算器', path: '/toolbox', perm: 'TOOLBOX' },
  { icon: User, color: '#be185d', bg: '#fbe7f0', title: '找律师', desc: '认证律师大厅，按专长精准匹配', path: '/lawyers' },
  { icon: EditPen, color: '#087564', bg: '#e4f3ee', title: '意见反馈', desc: '提交问题、建议或查看平台回复', path: '/feedback', roles: ['USER', 'LAWYER', 'ENTERPRISE'] },
]

/** 普通用户专属服务 */
export const userServices = [
  { icon: Umbrella, color: '#c2410c', bg: '#fdeee4', title: '法律援助', desc: '为经济困难群众提供免费法律服务', path: '/legal-aid', roles: ['USER'], perm: 'LEGAL_AID' },
  { icon: Postcard, color: '#0e9f6e', bg: '#e2f6ec', title: '律师委托', desc: '在线委托律师办理案件', path: '/lawyer-service', roles: ['USER'], perm: 'LAWYER_SERVICE' },
]

/** 律师专属服务 */
export const lawyerServices = [
  { icon: ScaleToOriginal, color: '#7c3aed', bg: '#f1e9fe', title: '诉讼智能', desc: '案件分析、庭审提纲、风险提示', path: '/litigation', roles: ['LAWYER'] },
  { icon: EditPen, color: '#1a56db', bg: '#e8effc', title: '律师工作台', desc: '处理咨询、案件与委托', path: '/lawyer', roles: ['LAWYER'] },
  { icon: Folder, color: '#0d9488', bg: '#e0f4f1', title: '案件管理', desc: '承办案件全流程管理', path: '/lawyer/cases', roles: ['LAWYER'] },
  { icon: User, color: '#be185d', bg: '#fbe7f0', title: '客户管理', desc: '客户台账与跟进管理', path: '/lawyer/clients', roles: ['LAWYER'] },
  { icon: UserFilled, color: '#2563eb', bg: '#e6edfe', title: '团队管理', desc: '团队成员、角色与在职状态', path: '/lawyer/team', roles: ['LAWYER'] },
]

/** 企业专属服务 */
export const enterpriseServices = [
  { icon: OfficeBuilding, color: '#0d9488', bg: '#e0f4f1', title: '企业工作台', desc: '查看日程、到期提醒和企业资料', path: '/enterprise', roles: ['ENTERPRISE'] },
  { icon: OfficeBuilding, color: '#0d9488', bg: '#e0f4f1', title: '尽职调查', desc: '整理尽调材料与风险清单', path: '/due-diligence', roles: ['ENTERPRISE'], perm: 'ENTERPRISE' },
  { icon: Files, color: '#2563eb', bg: '#e6edfe', title: '合同管理', desc: '版本对比、审查与归档', path: '/enterprise/contracts', roles: ['ENTERPRISE'], perm: 'CONTRACT' },
  { icon: Calendar, color: '#09685b', bg: '#e4f3ee', title: '合同履约', desc: '跟踪收付、交付、验收与续约', path: '/enterprise/obligations', roles: ['ENTERPRISE'], perm: 'CONTRACT' },
  { icon: CircleCheck, color: '#0e9f6e', bg: '#e2f6ec', title: '合规体检', desc: '企业合规风险智能检测', path: '/enterprise/compliance', roles: ['ENTERPRISE'], perm: 'COMPLIANCE' },
  { icon: OfficeBuilding, color: '#b45309', bg: '#fbf0dd', title: '知识产权', desc: '商标、专利、著作权台账管理', path: '/enterprise/ip', roles: ['ENTERPRISE'], perm: 'ENTERPRISE' },
  { icon: Coin, color: '#d97706', bg: '#fdf1dd', title: '投融资管理', desc: '融资轮次与对外投资台账', path: '/enterprise/investment', roles: ['ENTERPRISE'], perm: 'ENTERPRISE' },
  { icon: DocumentChecked, color: '#0891b2', bg: '#e0f2f7', title: '法律审核', desc: '合同、文件、合规事项审核', path: '/enterprise/legal-review', roles: ['ENTERPRISE'], perm: 'ENTERPRISE' },
]

/**
 * 根据用户类型 + 权限码过滤服务列表
 * @param {string} userType 用户类型 USER/LAWYER/ENTERPRISE/ADMIN
 * @param {boolean} isLoggedIn 是否已登录
 * @param {string[]} permCodes 当前用户可见服务模块权限码（可为空数组/未定义）
 * @returns 过滤后的服务列表
 */
export function filterServices(list, userType, isLoggedIn, permCodes) {
  const t = userType || ''
  const hasPerms = Array.isArray(permCodes) && permCodes.length > 0
  return list.filter(s => {
    if (!s.roles) return true
    if (t === 'ADMIN') return true
    if (!isLoggedIn) return false
    return s.roles.includes(t)
  }).filter(s => {
    // 后台已为登录用户下发权限码时，按权限点联动；未加载则按角色兜底
    if (!s.perm) return true
    if (!hasPerms) return true
    return permCodes.includes(s.perm)
  })
}

/** 获取某角色可见的全部服务（通用 + 专属） */
export function allServicesFor(userType, isLoggedIn, permCodes) {
  const all = [
    ...commonServices,
    ...userServices,
    ...lawyerServices,
    ...enterpriseServices,
  ]
  return filterServices(all, userType, isLoggedIn, permCodes)
}
