const { api } = require('../config')
const routes = ['/case/regulation/search', '/case/search', '/consultation/my', '/consultation/case/list']
const status = { IN_PROGRESS: '承办中', CLOSED: '已结案', ARCHIVED: '已归档' }

function item(row, tab) {
  if (tab === 0) return { id: row.id, title: row.title, note: row.issuingAuthority || row.lawType }
  if (tab === 1) return { id: row.id, title: (row.abstractText || row.causeName || '公开案例').slice(0,90), note: row.courtName }
  if (tab === 2) return { id: row.id, title: row.title, note: row.answer || '等待答复', body: row.question }
  return { id: row.id, title: row.caseName, note: status[row.status] || row.status, body: row.remark }
}

Page({
  data: {
    tabs: ['法规','案例','咨询','案件'], tab: 0, busy: false, logged: false, lawyer: false,
    keyword: '', rows: [], page: 0, total: 0, error: '', answer: '', detail: null, question: '',
  },
  async request(path, data, method = 'GET') {
    if (!/^https:\/\/[a-z0-9.-]+\/api$/i.test(api)) throw Error('请先在工程中配置 HTTPS 服务域名')
    const token = this.token
    return new Promise((resolve,reject) => wx.request({
      method, url: api + path, data, timeout: 30000,
      header: token ? { Authorization: 'Bearer ' + token } : {},
      success: ({data: result, statusCode}) => {
        if (statusCode === 401 && token) {
          this.logout()
          return reject(Error('登录已过期，请重新登录'))
        }
        if (statusCode !== 200 || !result || result.code !== 0) return reject(Error(result && result.msg || '请求失败'))
        resolve(result.data)
      },
      fail: () => reject(Error('无法访问服务器，请检查网络及合法域名设置')),
    }))
  },
  async run(action) {
    if (this.data.busy) return
    this.setData({busy:true,error:''})
    try { await action() } catch (error) { this.setData({error:error.message}) }
    finally { this.setData({busy:false}) }
  },
  switchTab(e) {
    if (this.data.busy) return
    const tab = Number(e.currentTarget.dataset.tab)
    this.setData({tab, keyword:'', rows:[], total:0, page:0, error:'', answer:'', detail:null})
    if (this.data.logged && (tab === 2 || tab === 3 && this.data.lawyer)) this.search()
  },
  login(e) {
    const {account,password} = e.detail.value
    if (!account.trim() || !password) return this.setData({error:'请填写账号和密码'})
    this.run(async () => {
      const user = await this.request('/auth/login',{account:account.trim(),password},'POST')
      if (!user.token) throw Error('未取得登录信息')
      this.token = user.token
      const lawyer = user.userType === 'LAWYER'
      this.setData({logged:true,lawyer})
      if (this.data.tab === 2 || lawyer) await this.load(1)
    })
  },
  logout() {
    this.token = ''
    this.setData({logged:false,lawyer:false,rows:[],page:0,total:0,question:'',answer:'',detail:null,error:'',keyword:''})
  },
  input(e) { this.setData({[e.currentTarget.dataset.key]:e.detail.value}) },
  search() { this.run(() => this.load(1)) },
  more() { this.run(() => this.load(this.data.page + 1)) },
  async load(page) {
    const {tab, keyword, rows} = this.data
    const query = page === 1 ? keyword.trim() : this.query
    if (tab < 2 && !query) throw Error('请输入检索关键词')
    const result = await this.request(routes[tab],{page,size:10,...(query && tab < 2 ? {keyword:query} : {})})
    this.query = query
    this.setData({rows:(page === 1 ? [] : rows).concat(result.list.map(row=>item(row,tab))),total:result.total,page})
  },
  open(e) {
    const {tab, rows} = this.data
    if (tab > 1) return
    const row = rows[e.currentTarget.dataset.index]
    this.run(async () => {
      const record = await this.request(tab ? '/case/' + row.id : '/case/regulation/' + row.id + '/detail')
      this.parts = tab ? [record.fullText || [record.abstractText,record.focusPoints,record.judgmentResult].filter(Boolean).join('\n')]
        : (record.articles || []).map(a=>a.articleNo + '　' + a.content)
      if (!this.parts.length) this.parts = [record.content || '仅有索引，暂无正文']
      this.title = row.title
      this.showPart(0)
    })
  },
  showPart(start) {
    this.setData({detail:{title:this.title, text:this.parts.slice(start,start+20).join('\n\n'),start,total:this.parts.length}})
    wx.pageScrollTo({scrollTop:0,duration:0})
  },
  turn(e) { this.showPart(this.data.detail.start + Number(e.currentTarget.dataset.step)) },
  close() { this.parts = []; this.setData({detail:null}) },
  ask() {
    const question = this.data.question.trim()
    if (!question) return this.setData({error:'请填写咨询问题'})
    this.run(async () => {
      const result = await this.request('/consultation',{type:'AI',question,title:Array.from(question).slice(0,20).join('')},'POST')
      this.setData({question:'',answer:result.answer || '已提交，可刷新查看答复'})
      await this.load(1)
    })
  },
})
