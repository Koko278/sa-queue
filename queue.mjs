export function processRequest(state, issue, owner) {
  const {line, done} = state
  const login = issue.user.login
  const [prefix, action, id, next] = issue.title.split(' ')
  if (prefix !== 'SA' || issue.pull_request) return 'Неизвестная команда'
  const index = line.findIndex(item => item.id === Number(id))
  const item = line[index]
  const admin = login === owner
  const mine = item && item.login === login
  const details = (issue.body || '').split(/\r?\n/).map(s => s.trim())
  const [name, group, works] = details
  if (action === 'join' || action === 'edit') {
    if (!name || !group || !works || name.length > 50 || group.length > 24 || works.length > 200)
      return 'Проверьте имя, группу и список работ'
    if (action === 'join') {
      if (state.paused) return 'Запись приостановлена'
      if (line.some(row => row.login === login)) return 'Вы уже в очереди'
      line.push({id:issue.number, login, name, group, works})
      return 'Вы в очереди'
    }
    if (!mine) return 'Можно изменить только свою запись'
    Object.assign(item, {name, group, works})
    return 'Запись изменена'
  }
  if (admin && ['pause','resume'].includes(action)) {
    state.paused = action === 'pause'
    return 'Статус записи обновлён'
  }
  if (!item || !(admin || mine)) return 'Запись недоступна'
  if (action === 'leave') {
    line.splice(index, 1)
    return 'Запись удалена'
  }
  if (item.active) {
    if (admin && action === 'finish') {
      done.unshift(line.shift())
      done.splice(100)
      state.total = (state.total || 0) + 1
      return 'Сдача завершена'
    }
    if (admin && action === 'return') {
      delete item.active
      return 'Вызов отменён'
    }
    return 'Сдача уже началась'
  }
  if (action === 'pass' && line[index+1]?.id === Number(next)) {
    line.splice(index, 1)
    line.splice(index+1, 0, item)
    return 'Следующий участник прошёл вперёд'
  }
  if (admin && action === 'call' && index === 0) {
    item.active = true
    return 'Участник вызван'
  }
  if (admin && action === 'last') {
    line.push(...line.splice(index, 1))
    return 'Участник перенесён в конец'
  }
  return 'Очередь изменилась. Обновите страницу'
}

async function run() {
  const repo = process.env.GITHUB_REPOSITORY
  async function api(path, data) {
    const response = await fetch('https://api.github.com/repos/'+repo+'/issues'+path, {
      method: data ? 'PATCH' : 'GET',
      headers: {Authorization:'Bearer '+process.env.GH_TOKEN, 'Content-Type':'application/json'},
      body: JSON.stringify(data)
    })
    if (!response.ok) throw Error(String(response.status))
    return response.json()
  }
  const record = await api('/1')
  const state = JSON.parse(record.body.split('<!--queue-->')[1].split('<!--end-->')[0])
  state.line ??= []
  state.done ??= []
  const pending = []
  for (let page=1; ; page++) {
    const issues = await api('?state=all&per_page=100&sort=created&direction=desc&page='+page)
    pending.push(...issues.filter(i => i.number > (state.cursor || 1) && i.title.startsWith('SA ') && !i.pull_request))
    if (issues.length < 100 || issues.at(-1).number <= (state.cursor || 1)) break
  }
  for (const issue of pending.sort((a,b) => a.number-b.number)) {
    const message = processRequest(state, issue, repo.split('/')[0])
    state.cursor = issue.number
    const json = JSON.stringify(state).replaceAll('<','\\u003c').replaceAll('>','\\u003e')
    if (json.length > 64000) throw Error('Queue storage full')
    await api('/1', {body:'[Открыть очередь](https://koko278.github.io/sa-queue/)\n<!--queue-->\n'+json+'\n<!--end-->'})
    await api('/'+issue.number, {state:'closed', title:message+' · #'+issue.number})
  }
}
if (process.env.GITHUB_ACTIONS) await run()
