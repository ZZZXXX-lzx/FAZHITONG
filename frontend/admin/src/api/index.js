import request from './request'

export const profileReviewApi = {
  list: (kind, params) => request.get('/user/profile-reviews/' + kind, { params }),
  detail: (kind, id) => request.get('/user/profile-reviews/' + kind + '/' + id),
}

export const userApi = {
  list: (params) => request.get('/user/list', { params }),
  getById: (id) => request.get(`/user/${id}`),
  create: (data) => request.post('/user', data),
  update: (data) => request.put('/user', data),
  delete: (id) => request.delete(`/user/${id}`),
  roles: () => request.get('/user/roles'),
  dashboardStats: () => request.get('/user/dashboard/stats'),
  systemConfig: () => request.get('/user/system-config'),
  saveSystemConfig: (data) => request.put('/user/system-config', data),
}

export const roleApi = {
  create: (data) => request.post('/user/role', data),
  update: (data) => request.put('/user/role', data),
  delete: (id) => request.delete(`/user/role/${id}`),
  permissions: () => request.get('/user/role/permissions'),
  detail: (id) => request.get(`/user/role/${id}`),
  assign: (id, permissionIds) => request.put(`/user/role/${id}/permissions`, permissionIds),
}

export const lawyerApi = {
  list: (params) => request.get('/user/lawyer/list', { params }),
  getByUserId: (userId) => request.get(`/user/lawyer/info/${userId}`),
  submit: (data) => request.post('/user/lawyer/submit', data),
  audit: (id, status, revision, remark) => request.post(`/user/lawyer/audit/${id}`, { remark }, { params: { status, revision } }),
}

export const enterpriseApi = {
  list: (params) => request.get('/user/enterprise/list', { params }),
  getByUserId: (userId) => request.get(`/user/enterprise/info/${userId}`),
  submit: (data) => request.post('/user/enterprise/submit', data),
  audit: (id, status, revision, remark) => request.post(`/user/enterprise/audit/${id}`, { remark }, { params: { status, revision } }),
}

export const documentApi = {
  categories: () => request.get('/document/categories'),
  templates: (params) => request.get('/document/admin/templates', { params }),
  getTemplate: (id) => request.get(`/document/templates/${id}`),
  createTemplate: (data) => request.post('/document/templates', data),
  updateTemplate: (id, data) => request.put(`/document/templates/${id}`, data),
  toggleStatus: (id, status) => request.post(`/document/templates/${id}/status`, null, { params: { status } }),
  uploadFile: (formData) => request.post('/document/file/upload', formData, { headers: { 'Content-Type': 'multipart/form-data' } }),
}

export const consultationApi = {
  list: (params) => request.get('/consultation/all', { params }),
  getById: (id) => request.get(`/consultation/${id}`),
  pending: (params) => request.get('/consultation/pending', { params }),
  answer: (id, _lawyerId, answer) => request.post(`/consultation/${id}/answer`, { answer }),
}

export const libraryApi = {
  reviews: (data) => request.post('/case/library/reviews/search', data),
  exportReviews: (data) => request.post('/case/library/reviews/export', data),
  recheck: (sourceUrl) => request.post('/case/library/reviews/recheck', { sourceUrl }, { quiet: true }),
  quality: () => request.get('/case/library/quality'),
  status: () => request.get('/case/library/status'),
  sync: () => request.post('/case/library/sync'),
}

export const caseApi = {
  search: (params) => request.get('/case/search', { params }),
  getById: (id) => request.get(`/case/${id}`),
}

export const regulationApi = {
  maintenance: params => request.get('/case/regulation/maintenance', { params }),
  search: (params) => request.get('/case/regulation/search', { params }),
  getById: (id) => request.get(`/case/regulation/${id}`),
  getDetail: (id) => request.get(`/case/regulation/${id}/detail`),
  articles: (id) => request.get(`/case/regulation/${id}/articles`),
  create: (data) => request.post('/case/regulation', data),
  update: (data) => request.put('/case/regulation', data),
  remove: (id, revision) => request.delete(`/case/regulation/${id}`, { params: { revision } }),
  addArticle: (id, data) => request.post(`/case/regulation/${id}/articles`, data),
  updateArticle: (articleId, data) => request.put(`/case/regulation/articles/${articleId}`, data),
  deleteArticle: (articleId, revision) => request.delete(`/case/regulation/articles/${articleId}`, { params: { revision } }),
  importRegulations: (list) => request.post('/case/regulation/import', list),
  importFile: (formData) => request.post('/case/regulation/import-file', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  }),
}

export const paymentApi = {
  orders: (params) => request.get('/payment/admin/orders', { params }),
  stats: () => request.get('/payment/admin/stats'),
}

export const knowledgeApi = {
  categories: () => request.get('/case/knowledge/categories'),
  articles: (params) => request.get('/case/knowledge/admin/articles', { params }),
  create: (data) => request.post('/case/knowledge/articles', data),
  update: (id, data) => request.put(`/case/knowledge/articles/${id}`, data),
  toggleStatus: (id, status) => request.post(`/case/knowledge/articles/${id}/status`, null, { params: { status } }),
}
export const feedbackApi = {
  list: (params) => request.get('/user/feedback/list', { params }),
  reply: (id, reply) => request.post(`/user/feedback/${id}/reply`, { reply }),
}
export const legalAidApi = {
  list: (params) => request.get('/consultation/legal-aid/list', { params }),
  getById: (id) => request.get(`/consultation/legal-aid/${id}`),
  audit: (id, status, remark, assignedLawyerId) => request.post(`/consultation/legal-aid/${id}/audit`, { status, remark, assignedLawyerId }),
}
export const reviewApi = {
  list: (params) => request.get('/user/review/list', { params }),
  toggleStatus: (id, status) => request.post(`/user/review/${id}/status`, null, { params: { status } }),
}
export const lawyerServiceApi = {
  lawyerCases: (params) => request.get('/consultation/lawyer-service/lawyer', { params }),
  accept: (id, remark) => request.post(`/consultation/lawyer-service/${id}/accept`, { lawyerRemark: remark }),
  finish: (id) => request.post(`/consultation/lawyer-service/${id}/finish`),
}
export const operationLogApi = {
  types: () => request.get('/user/operation-log/types'),
  list: (params) => request.get('/user/operation-log/list', { params }),
  export: (filters) => request.post('/user/operation-log/export', filters),
}
