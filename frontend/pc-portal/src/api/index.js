import request from './request'

export const authApi = {
  login: (data) => request.post('/auth/login', data),
  register: (data) => request.post('/auth/register', data),
}

export const userApi = {
  getById: (id) => request.get(`/user/${id}`),
  list: (params) => request.get('/user/list', { params }),
  create: (data) => request.post('/user', data),
  update: (data) => request.put('/user', data),
  delete: (id) => request.delete(`/user/${id}`),
  lawyer: (id) => request.get(`/user/lawyer/info/${id}`),
  submitLawyer: (data) => request.post('/user/lawyer/submit', data),
  enterprise: (id) => request.get(`/user/enterprise/info/${id}`),
  submitEnterprise: (data) => request.post('/user/enterprise/submit', data),
  roles: () => request.get('/user/roles'),
  perms: () => request.get('/user/role/perms'),
  systemConfig: () => request.get('/user/system-config'),
}

export const documentApi = {
  categories: () => request.get('/document/categories'),
  templates: (params) => request.get('/document/templates', { params }),
  getTemplate: (id) => request.get(`/document/templates/${id}`),
  generate: (params) => request.post('/document/generate', params.data, { params: { templateId: params.templateId } }),
  records: (userId) => request.get('/document/records', { params: { userId } }),
  aiDraft: (type, description) => request.post('/document/ai-draft', { type, description }, { params: { includeSource: true } }),
  saveDraft: (payload) => request.post('/document/drafts', payload),
  deleteRecord: (id, userId) => request.delete(`/document/records/${id}`, { params: { userId } }),
}

export const consultationApi = {
  create: ({ title, question, type }) => request.post('/consultation', { title, question, type }),
  answer: (id, _lawyerId, answer) => request.post(`/consultation/${id}/answer`, { answer }),
  my: (userId, params) => request.get('/consultation/my', { params: { userId, ...params } }),
  lawyer: (lawyerId, params) => request.get('/consultation/lawyer', { params: { lawyerId, ...params } }),
  pending: (params) => request.get('/consultation/pending', { params }),
  all: (params) => request.get('/consultation/all', { params }),
  getById: (id) => request.get(`/consultation/${id}`),
  caseList: (params) => request.get('/consultation/case/list', { params }),
  caseCreate: (data) => request.post('/consultation/case', data),
  caseUpdate: (data) => request.put('/consultation/case', data),
  caseTransition: (id, action) => request.post(`/consultation/case/${id}/transition`, null, { params: { action } }),
  caseDelete: (id) => request.delete(`/consultation/case/${id}`),
  caseStats: (lawyerId) => request.get('/consultation/case/stats', { params: { lawyerId } }),
  clientList: (params) => request.get('/consultation/client/list', { params }),
  clientCreate: (data) => request.post('/consultation/client', data),
  clientUpdate: (data) => request.put('/consultation/client', data),
  clientDelete: (id) => request.delete(`/consultation/client/${id}`),
  teamList: (params) => request.get('/consultation/team/list', { params }),
  teamCreate: (data) => request.post('/consultation/team', data),
  teamUpdate: (data) => request.put('/consultation/team', data),
  teamDelete: (id) => request.delete(`/consultation/team/${id}`),
}

export const contractApi = {
  upload: (params) => request.post('/contract/upload', null, { params }),
  review: (id, riskReport, riskLevel) => request.post(`/contract/${id}/review`, null, { params: { riskReport, riskLevel } }),
  records: (params) => request.get('/contract/records', { params }),
  summary: () => request.get('/contract/enterprise/summary'),
  enterpriseList: (params) => request.get('/contract/enterprise/list', { params }),
  createEnterprise: (data) => request.post('/contract/enterprise', data),
  aiReview: (text, dimension) => request.post('/contract/ai-review', { text, dimension }),
  get: (id) => request.get(`/contract/enterprise/${id}`),
  history: (id) => request.get(`/contract/enterprise/${id}/versions`),
  revise: (id, data) => request.post(`/contract/enterprise/${id}/versions`, data),
  version: (id, revision) => request.get(`/contract/enterprise/${id}/versions/${revision}`),
  reviewVersion: (id, revision, dimension) => request.post(`/contract/enterprise/${id}/versions/${revision}/review`, null, { params: { dimension } }),
  latestReview: (id, revision) => request.get(`/contract/enterprise/${id}/versions/${revision}/review`),
  transition: (id, revision, action, signerName) => request.post(`/contract/enterprise/${id}/transition`, null, { params: { revision, action, signerName } }),
  expiring: (days = 30) => request.get('/contract/enterprise/expiring', { params: { days } }),
  ipList: (params) => request.get('/contract/ip/list', { params }),
  ipCreate: (data) => request.post('/contract/ip', data),
  ipUpdate: (data) => request.put('/contract/ip', data),
  ipDelete: (id) => request.delete(`/contract/ip/${id}`),
  ipExpiring: (days) => request.get('/contract/ip/expiring', { params: { days } }),
  investmentList: (params) => request.get('/contract/investment/list', { params }),
  investmentCreate: (data) => request.post('/contract/investment', data),
  investmentUpdate: (data) => request.put('/contract/investment', data),
  investmentDelete: (id) => request.delete(`/contract/investment/${id}`),
  legalReviewList: (params) => request.get('/contract/legal-review/list', { params }),
  legalReviewCreate: (data) => request.post('/contract/legal-review', data),
  legalReviewUpdate: (data) => request.put('/contract/legal-review', data),
  legalReviewDelete: (id) => request.delete(`/contract/legal-review/${id}`),
  legalReviewReview: (id, data) => request.post(`/contract/legal-review/${id}/review`, data),
}

export const caseApi = {
  search: (params) => request.get('/case/search', { params }),
  getById: (id) => request.get(`/case/${id}`),
  stats: () => request.get('/case/stats'),
  analysis: (id) => request.post(`/case/${id}/analysis`),
  litigation: (cause, description) => request.post('/case/litigation/analyze',
 { cause, description }),
  dueDiligence: (companyName, focus) => request.post('/case/due-diligence/report', { companyName, focus }),
}

export const complianceApi = {
  questions: () => request.get('/user/compliance/questions'),
  submitAnswers: (data) => request.post('/user/compliance/answers', data),
  report: () => request.get('/user/compliance/report'),
}

export const regulationApi = {
  search: (params) => request.get('/case/regulation/search', { params }),
  getById: (id) => request.get(`/case/regulation/${id}`),
  getDetail: (id) => request.get(`/case/regulation/${id}/detail`),
  articles: (id) => request.get(`/case/regulation/${id}/articles`),
  resolveRefs: (quote) => request.get('/case/regulation/resolve', { params: { quote } }),
}

export const paymentApi = {
  createOrder: (params) => request.post('/payment/order', null, { params }),
  pay: (orderId) => request.post(`/payment/pay/${orderId}`),
  orders: (params) => request.get('/payment/orders', { params }),
  adminOrders: (params) => request.get('/payment/admin/orders', { params }),
  member: (userId) => request.get('/payment/member', { params: { userId } }),
}

export const dashboardApi = {
  stats: () => request.get('/user/dashboard/stats'),
}

export const knowledgeApi = {
  categories: () => request.get('/case/knowledge/categories'),
  articles: (params) => request.get('/case/knowledge/articles', { params }),
  getArticle: (id) => request.get(`/case/knowledge/articles/${id}`),
  retrieve: (query, topK) => request.post('/case/kb/retrieve', { query, topK }),
  kgGraph: (domain) => request.get('/case/kg/graph', { params: { domain } }),
  kgDomains: () => request.get('/case/kg/domains'),
  kgRelated: (keyword) => request.get('/case/kg/related', { params: { keyword } }),
}
export const notificationApi = {
  list: (params) => request.get('/user/notification/list', { params }),
  unreadCount: (userId) => request.get('/user/notification/unread-count', { params: { userId } }),
  read: (id) => request.post(`/user/notification/read/${id}`),
  readAll: (userId) => request.post('/user/notification/read-all', null, { params: { userId } }),
}
export const reviewApi = {
  create: (data) => request.post('/user/review', data),
  list: (params) => request.get('/user/review/list', { params }),
  my: (params) => request.get('/user/review/my', { params }),
  summary: (params) => request.get('/user/review/summary', { params }),
}
export const favoriteApi = {
  add: (data) => request.post('/user/favorite', data),
  remove: (params) => request.delete('/user/favorite', { params }),
  list: (params) => request.get('/user/favorite/list', { params }),
  check: (params) => request.get('/user/favorite/check', { params }),
  count: (params) => request.get('/user/favorite/count', { params }),
}
export const feedbackApi = {
  submit: (data) => request.post('/user/feedback', data),
  my: (params) => request.get('/user/feedback/my', { params }),
}
export const legalAidApi = {
  apply: (data) => request.post('/consultation/legal-aid', data),
  my: (params) => request.get('/consultation/legal-aid/my', { params }),
  getById: (id) => request.get(`/consultation/legal-aid/${id}`),
}
export const lawyerServiceApi = {
  create: (data) => request.post('/consultation/lawyer-service', data),
  my: (params) => request.get('/consultation/lawyer-service/my', { params }),
  lawyerCases: (params) => request.get('/consultation/lawyer-service/lawyer', { params }),
  getById: (id) => request.get(`/consultation/lawyer-service/${id}`),
  accept: (id, remark) => request.post(`/consultation/lawyer-service/${id}/accept`, { lawyerRemark: remark }),
  start: (id) => request.post(`/consultation/lawyer-service/${id}/start`),
  finish: (id) => request.post(`/consultation/lawyer-service/${id}/finish`),
  cancel: (id) => request.post(`/consultation/lawyer-service/${id}/cancel`),
  lawyers: (params) => request.get('/consultation/lawyer-service/lawyers', { params }),
  prices: (lawyerId) => request.get(`/consultation/lawyer-service/prices/${lawyerId}`),
}
