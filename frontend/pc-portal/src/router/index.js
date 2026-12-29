import { shallowRef } from 'vue'
import { installPageLoading } from '../../../shared/navigation.js'
import { localPath } from '../../../shared/redirect.js'
import { createRouter, createWebHistory, loadRouteLocation } from 'vue-router'
import { useAppStore } from '@/store/app'
import { useUserStore } from '@/store/user'
import { ElMessage } from 'element-plus'

const routes = [
  {
    path: '/',
    component: () => import('@/views/layout/MainLayout.vue'),
    children: [
      { path: '', name: 'Home', component: () => import('@/views/c/home/HomePage.vue'), meta: { title: '首页' } },
      { path: 'services', name: 'MobileServices', component: () => import('@/views/c/mobile/MobileServices.vue'), meta: { title: '全部服务' } },
      { path: 'agenda', name: 'Agenda', component: () => import('@/views/agenda/AgendaPage.vue'), meta: { title: '我的日程', requiresAuth: true } },
      { path: 'research', name: 'ResearchLibrary', component: () => import('@/views/c/research/ResearchLibrary.vue'), meta: { title: '研究资料夹', requiresAuth: true } },
      { path: 'mine', name: 'Mine', component: () => import('@/views/c/mobile/MinePage.vue'), meta: { title: '我的' } },
      { path: 'documents', name: 'Documents', component: () => import('@/views/c/documents/DocumentList.vue'), meta: { title: '文书生成' } },
      { path: 'documents/:id', name: 'DocumentDetail', component: () => import('@/views/c/documents/DocumentDetail.vue'), meta: { title: '文书详情' } },
      { path: 'consultation', name: 'Consultation', component: () => import('@/views/c/consultation/ConsultationPage.vue'), meta: { title: '法律咨询' } },
      { path: 'studio', name: 'Studio', component: () => import('@/views/c/studio/Studio.vue'), meta: { title: '办案工作台' } },
      { path: 'case-watch', name: 'CaseWatch', component: () => import('@/views/c/cases/CaseWatch.vue'), meta: { title: '案例追踪', requiresAuth: true } },
      { path: 'case-follow', name: 'CaseFollow', component: () => import('@/views/c/cases/CaseFollow.vue'), meta: { title: '单篇追踪', requiresAuth: true } },
      { path: 'case-analytics', name: 'CaseAnalytics', component: () => import('@/views/c/cases/CaseAnalytics.vue'), meta: { title: '全库裁判统计' } },
      { path: 'case-insights', name: 'CaseInsights', component: () => import('@/views/c/cases/CaseInsights.vue'), meta: { title: '案例深度分析' } },
      { path: 'cases', name: 'Cases', component: () => import('@/views/c/cases/CaseSearch.vue'), meta: { title: '案例检索' } },
      { path: 'law-timeline', name: 'LawTimeline', component: () => import('@/views/c/regulations/LawTimeline.vue'), meta: { title: '法律时光机' } },
      { path: 'regulations', name: 'Regulations', component: () => import('@/views/c/regulations/RegulationLibrary.vue'), meta: { title: '法律法规库' } },
      { path: 'templates', name: 'Templates', component: () => import('@/views/c/templates/TemplateList.vue'), meta: { title: '合同模板' } },
      { path: 'lawyer', name: 'LawyerHome', component: () => import('@/views/lawyer/home/LawyerHome.vue'), meta: { title: '律师工作台', roles: ['LAWYER', 'ADMIN'] } },
      { path: 'lawyer/templates', name: 'LawyerTemplates', component: () => import('@/views/lawyer/templates/LawyerTemplates.vue'), meta: { title: '律师文书起草', roles: ['LAWYER', 'ADMIN'] } },
      { path: 'lawyer/profile', name: 'LawyerProfile', component: () => import('@/views/lawyer/profile/LawyerProfile.vue'), meta: { title: '律师资料', roles: ['LAWYER', 'ADMIN'] } },
      { path: 'lawyer/cases', name: 'LawyerCases', component: () => import('@/views/lawyer/cases/CaseManage.vue'), meta: { title: '案件管理', roles: ['LAWYER', 'ADMIN'] } },
      { path: 'lawyer/cases/:id', name: 'CaseWorkspace', component: () => import('@/views/lawyer/cases/CaseWorkspace.vue'), meta: { title: '案件工作台', roles: ['LAWYER', 'ADMIN'] } },
      { path: 'lawyer/clients', name: 'LawyerClients', component: () => import('@/views/lawyer/clients/ClientManage.vue'), meta: { title: '客户管理', roles: ['LAWYER', 'ADMIN'] } },
      { path: 'lawyer/team', name: 'LawyerTeam', component: () => import('@/views/lawyer/team/TeamManage.vue'), meta: { title: '团队管理', roles: ['LAWYER', 'ADMIN'] } },
      { path: 'enterprise', name: 'EnterpriseHome', component: () => import('@/views/enterprise/home/EnterpriseHome.vue'), meta: { title: '企业工作台', roles: ['ENTERPRISE', 'ADMIN'] } },
      { path: 'enterprise/contracts', name: 'EnterpriseContracts', component: () => import('@/views/enterprise/contracts/ContractManage.vue'), meta: { title: '合同管理', roles: ['ENTERPRISE', 'ADMIN'] } },
      { path: 'enterprise/obligations', name: 'Obligations', component: () => import('@/views/enterprise/obligations/Obligations.vue'), meta: { title: '合同履约', roles: ['ENTERPRISE', 'ADMIN'] } },
      { path: 'enterprise/contracts/:id', name: 'ContractDetail', component: () => import('@/views/enterprise/contracts/ContractDetail.vue'), meta: { title: '合同详情', roles: ['ENTERPRISE', 'ADMIN'] } },
      { path: 'enterprise/compliance', name: 'EnterpriseCompliance', component: () => import('@/views/enterprise/compliance/CompliancePage.vue'), meta: { title: '合规体检', roles: ['ENTERPRISE', 'ADMIN'] } },
      { path: 'enterprise/ip', name: 'EnterpriseIp', component: () => import('@/views/enterprise/ip/IpManage.vue'), meta: { title: '知识产权管理', roles: ['ENTERPRISE', 'ADMIN'] } },
      { path: 'enterprise/investment', name: 'EnterpriseInvestment', component: () => import('@/views/enterprise/investment/InvestmentManage.vue'), meta: { title: '投融资管理', roles: ['ENTERPRISE', 'ADMIN'] } },
      { path: 'enterprise/legal-review', name: 'EnterpriseLegalReview', component: () => import('@/views/enterprise/legal-review/LegalReviewManage.vue'), meta: { title: '法律审核', roles: ['ENTERPRISE', 'ADMIN'] } },
      { path: 'knowledge', name: 'Knowledge', component: () => import('@/views/c/knowledge/KnowledgePage.vue'), meta: { title: '法律知识库' } },
      { path: 'knowledge/:id', name: 'KnowledgeDetail', component: () => import('@/views/c/knowledge/KnowledgeDetail.vue'), meta: { title: '文章详情' } },
      { path: 'knowledge-graph', name: 'KnowledgeGraph', component: () => import('@/views/c/knowledge/KnowledgeGraph.vue'), meta: { title: '法律知识图谱' } },
      { path: 'lawyers', name: 'LawyerHall', component: () => import('@/views/c/lawyer/LawyerHall.vue'), meta: { title: '找律师' } },
      { path: 'notifications', name: 'Notifications', component: () => import('@/views/c/notification/NotificationPage.vue'), meta: { title: '消息中心', requiresAuth: true } },
      { path: 'toolbox', name: 'Toolbox', component: () => import('@/views/c/toolbox/ToolboxPage.vue'), meta: { title: '法律工具箱' } },
      { path: 'litigation', name: 'Litigation', component: () => import('@/views/c/toolbox/LitigationPage.vue'), meta: { title: '诉讼智能助手' } },
      { path: 'due-diligence', name: 'DueDiligence', component: () => import('@/views/c/toolbox/DueDiligencePage.vue'), meta: { title: '企业尽职调查' } },
      { path: 'feedback', name: 'Feedback', component: () => import('@/views/c/feedback/FeedbackPage.vue'), meta: { title: '意见反馈', requiresAuth: true } },
      { path: 'legal-aid', name: 'LegalAid', component: () => import('@/views/c/legal-aid/LegalAidPage.vue'), meta: { title: '法律援助', requiresAuth: true } },
      { path: 'entrustments', name: 'MyEntrustments', component: () => import('@/views/c/lawyer/Entrustments.vue'), meta: { title: '我的委托', requiresAuth: true } },
      { path: 'lawyer/entrustments', name: 'LawyerEntrustments', component: () => import('@/views/c/lawyer/Entrustments.vue'), props: { received: true }, meta: { title: '收到的委托', roles: ['LAWYER', 'ADMIN'] } },
      { path: 'lawyer-service', name: 'LawyerService', component: () => import('@/views/c/lawyer/LawyerServicePage.vue'), meta: { title: '律师委托', requiresAuth: true } },
    ],
  },
  { path: '/:pathMatch(.*)*', redirect: '/' },
  { path: '/login', name: 'Login', meta: { title: '登录' }, component: () => import('@/views/LoginPage.vue') },
  { path: '/register', name: 'Register', component: () => import('@/views/LoginPage.vue'), props: { register: true }, meta: { title: '免费注册' } },
]

const router = createRouter({
  history: createWebHistory(),
  scrollBehavior: (to, from, saved) => saved || (to.path === from.path ? false : { top: 0 }),
  routes,
})

export const pageNotice = shallowRef(null)
router.beforeEach(async (to, from) => {
  const user = useUserStore()
  if (user.isLoggedIn && !user.profileReady && to.path !== '/login' && to.path !== '/register') {
    const loading = { title: '账户资料', loading: true }
    pageNotice.value = loading
    const restored = await user.restoreProfile()
    if (pageNotice.value !== loading) return false
    pageNotice.value = null
    if (!restored) {
      const login = { path: '/login', query: { redirect: to.fullPath } }
      if (!user.isLoggedIn) return login
      pageNotice.value = {
        title: '账户资料', initial: !from.matched.length,
        href: localPath(to.fullPath) ? to.fullPath : '/',
        login: router.resolve(login).href,
      }
      return false
    }
  }
  const roles = to.meta.roles
  if ((roles || to.meta.requiresAuth) && !user.isLoggedIn) {
    return { path: '/login', query: { redirect: to.fullPath } }
  }
  if (roles && !roles.includes(user.userType)) {
    const remove = router.afterEach(target => {
      remove()
      if (target.path === '/') ElMessage.warning('您没有权限访问该页面')
    })
    return '/'
  }
})

installPageLoading(router, loadRouteLocation, pageNotice)

router.afterEach((to, from, failure) => {
  if (!failure) {
    useAppStore().applyTitle(to.meta.title)
  }
})

export default router
