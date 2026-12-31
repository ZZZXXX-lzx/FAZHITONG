import request from './request'

export const authApi = {
  login: (data) => request.post('/auth/login', data),
  register: (data) => request.post('/auth/register', data),
}

export const profileReviewApi = {
  list: (kind, params) => request.get('/user/profile-reviews/' + kind, { params }),
  detail: (kind, id) => request.get('/user/profile-reviews/' + kind + '/' + id),
}

export const userApi = {
  current: () => request.get('/user/me', { quiet: true, timeout: 8000, restoreSession: true }),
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
  systemConfig: () => request.get('/user/system-config', { quiet: true }),
}

const agenda = '/user/agenda'
export const agendaApi = {
  week: () => request.get(agenda + '/week'),
  reminders: params => request.get(agenda + '/reminders', { params }),
  snooze: data => request.post(agenda + '/reminders/snooze', data),
  list: ({ page, size, ...filters }) => filters.keyword
    ? request.post(agenda + '/search', filters, { params: { page, size } })
    : request.get(agenda, { params: { ...filters, page, size } }),
  create: (data, allowOverlap) => request.post(agenda + '/events', data, { params: { allowOverlap } }),
  edit: ({ id, revision }, data, allowOverlap) => request.put(agenda + '/events/' + id, data, { params: { revision, allowOverlap } }),
  remove: ({ id, revision }) => request.delete(agenda + '/events/' + id, { params: { revision } }),
  export: (filters, includeTitles) => request.post(agenda + '/export', filters, { params: { includeTitles } }),
}

export const savedSearchApi = {
  list: (kind) => request.get('/user/saved-searches', { params: { kind } }),
  create: (data) => request.post('/user/saved-searches', data),
  remove: (id) => request.delete('/user/saved-searches/' + id),
}

export const documentApi = {
  categories: () => request.get('/document/categories'),
  templates: (params) => request.get('/document/templates', { params }),
  getTemplate: (id) => request.get(`/document/templates/${id}`),
  generate: (params) => request.post('/document/generate', params.data, { params: { templateId: params.templateId } }),
  records: (params) => request.get('/document/records/page', { params }),
  record: (id) => request.get(`/document/records/${id}`),
  aiDraft: (type, description) => request.post('/document/ai-draft', { type, description }, { params: { includeSource: true } }),
  saveDraft: (payload) => request.post('/document/drafts', payload),
  deleteRecord: (id) => request.delete(`/document/records/${id}`),
}

export const consultationApi = {
  create: ({ title, question, type }) => request.post('/consultation', { title, question, type }),
  answer: (id, _lawyerId, answer) => request.post(`/consultation/${id}/answer`, { answer }),
  my: params => request.get('/consultation/my', { params, quiet: true }),
  lawyer: (lawyerId, params) => request.get('/consultation/lawyer', { params: { lawyerId, ...params } }),
  pending: (params) => request.get('/consultation/pending', { params }),
  all: (params) => request.get('/consultation/all', { params }),
  getById: (id) => request.get(`/consultation/${id}`),
  tasks: (params) => request.get('/consultation/tasks', { params }),
  applyChecklist: (caseId, items) => request.post('/consultation/tasks/case/' + caseId + '/checklist', { items }),
  createTask: (data) => request.post('/consultation/tasks', data),
  editTask: ({ id, revision }, data) => request.put(`/consultation/tasks/${id}`, data, { params: { revision } }),
  setTaskDone: ({ id, revision }, done) => request.put(`/consultation/tasks/${id}/done`, null, { params: { revision, done } }),
  deleteTask: ({ id, revision }) => request.delete(`/consultation/tasks/${id}`, { params: { revision } }),
  caseList: (params) => request.get('/consultation/case/list', { params }),
  caseCreate: (data) => request.post('/consultation/case', data),
  caseUpdate: (data) => request.put('/consultation/case', data),
  caseTransition: (id, action) => request.post(`/consultation/case/${id}/transition`, null, { params: { action } }),
  caseDelete: (id) => request.delete(`/consultation/case/${id}`),
  caseStats: (lawyerId) => request.get('/consultation/case/stats', { params: { lawyerId } }),
  clientById: (id) => request.get('/consultation/client/' + id),
  clientList: (params) => request.get('/consultation/client/list', { params }),
  clientCreate: (data) => request.post('/consultation/client', data),
  clientUpdate: (data) => request.put('/consultation/client', data),
  clientDelete: (id) => request.delete(`/consultation/client/${id}`),
  teamList: (params) => request.get('/consultation/team/list', { params }),
  teamCreate: (data) => request.post('/consultation/team', data),
  teamUpdate: (data) => request.put('/consultation/team', data),
  teamDelete: (id) => request.delete(`/consultation/team/${id}`),
}

const matter = id => '/consultation/case/' + id + '/workspace'
export const matterApi = {
  overview: id => request.get(matter(id)),
  activities: (id, params) => request.get(matter(id) + '/activities', { params }),
  addNote: (id, content) => request.post(matter(id) + '/notes', { content }),
  updateNote: (id, note, content) => request.put(matter(id) + '/notes/' + note.id, { content }, { params: { revision: note.revision } }),
  deleteNote: (id, note) => request.delete(matter(id) + '/notes/' + note.id, { params: { revision: note.revision } }),
  documents: (id, params) => request.get(matter(id) + '/documents', { params }),
  link: (id, recordId) => request.post(matter(id) + '/documents/' + recordId),
  unlink: (id, recordId) => request.delete(matter(id) + '/documents/' + recordId),
}

const plans = '/contract/enterprise/obligations'
export const obligationApi = {
  board: params => request.get(plans, { params }),
  summary: () => request.get(plans + '/summary'),
  history: (id, params) => request.get(plans + '/' + id + '/history', { params }),
  create: (contract, data) => request.post(plans, data, { params: { contractId: contract.id, contractRevision: contract.revision } }),
  edit: ({ id, revision }, data) => request.put(plans + '/' + id, data, { params: { revision } }),
  transition: ({ id, revision }, data) => request.post(plans + '/' + id + '/transition', data, { params: { revision } }),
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
  deadlines: (params) => request.get('/contract/enterprise/deadlines', { params }),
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

const library = '/case/research'
export const researchApi = {
  list: params => request.get(library, { params }),
  folders: () => request.get(library + '/folders'),
  find: params => request.get(library + '/find', { params }),
  save: (params, body) => request.post(library, body, { params }),
  edit: ({ id, revision }, body) => request.put(library + '/' + id, body, { params: { revision } }),
  remove: ({ id, revision }) => request.delete(library + '/' + id, { params: { revision } }),
  source: id => request.get(library + '/' + id + '/source'),
  acknowledge: ({ id, revision }, stamp) => request.put(library + '/' + id + '/acknowledge', { stamp }, { params: { revision } }),
  link: (id, caseId) => request.post(library + '/' + id + '/cases/' + caseId),
  unlink: (id, caseId) => request.delete(library + '/' + id + '/cases/' + caseId),
}

export const caseApi = {
  analytics: params => request.get('/case/analytics', { params, timeout: 45000 }),
  follow: id => request.post('/case/follow/case/' + id),
  search: (params) => request.get('/case/search', { params }),
  links: (params) => request.get('/case/links', { params }),
  linkedCases: (params) => request.get('/case/links/records', { params }),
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
  timeline: params => request.get('/case/regulation/timeline', { params }),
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
  categories: () => request.get('/case/knowledge/categories', { quiet: true }),
  articles: (params) => request.get('/case/knowledge/articles', { params, quiet: true }),
  getArticle: (id) => request.get(`/case/knowledge/articles/${id}`, { quiet: true }),
  retrieve: (query, topK) => request.post('/case/kb/retrieve', { query, topK }),
  kgGraph: (domain) => request.get('/case/kg/graph', { params: { domain } }),
  kgDomains: () => request.get('/case/kg/domains'),
  kgRelated: (keyword) => request.get('/case/kg/related', { params: { keyword } }),
}
export const notificationApi = {
  list: (params) => request.get('/user/notification/list', { params }),
  overview: () => request.get('/user/notification/overview', { quiet: true }),
  mark: (ids, read) => request.post('/user/notification/mark', { ids, read }),
  remove: id => request.delete('/user/notification/' + id),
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
  detail: id => request.get('/user/feedback/my/' + id),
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
