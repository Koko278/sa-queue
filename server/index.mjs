function processRequest(state, login, admin, command, fields) {
  const {line} = state

  const [action, id, next] = command.split(' ')

  const index = line.findIndex(item => item.id === Number(id))
  const item = line[index]


  const [name, works] = fields
  if (action === 'join' || action === 'edit') {
    if (!name || !works || name.length > 50 || works.length > 200)
      return 'Проверьте имя и список работ'
    if (action === 'join') {
      if (state.paused) return 'Запись приостановлена'
      if (line.some(row => row.login === login)) return 'Вы уже в очереди'
      line.push({id:++state.cursor, login, name, works})
      return 'Вы в очереди'
    }
    if (!item) return 'Записи уже нет в очереди'
    if (item.name !== fields[2] || item.works !== fields[3])
      return 'Запись уже изменили. Откройте её заново и проверьте данные.'
    Object.assign(item, {name, works})
    return 'Запись изменена'
  }
  if (admin && ['pause','resume'].includes(action)) {
    state.paused = action === 'pause'
    return 'Статус записи обновлён'
  }
  if (!item) return 'Запись недоступна'
  if (action === 'leave') {
    line.splice(index, 1)
    return 'Запись удалена'
  }
  if (item.active) {
    if (action === 'finish') {
      line.shift()
      return 'Сдача завершена'
    }
    if (action === 'return') {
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
  if (action === 'call' && index === 0) {
    item.active = true
    return 'Участник вызван'
  }
  if (action === 'last') {
    line.push(...line.splice(index, 1))
    return 'Участник перенесён в конец'
  }
  return 'Очередь изменилась. Обновите страницу'
}

const allowedOrigins = new Set(['https://koko278.github.io', 'https://niumui.ru', 'https://www.niumui.ru'])
export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin')
    const headers = {
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Cache-Control': 'no-store',
      'Vary': 'Origin'
    }
    if (allowedOrigins.has(origin)) headers['Access-Control-Allow-Origin'] = origin
    function reply(data, status=200) {
      return Response.json(data, {status, headers})
    }
    if (request.method === 'OPTIONS') return new Response(null,{headers})
    if (request.method !== 'POST') return reply({error:'POST required'},405)
    if (!request.headers.get('content-type')?.startsWith('application/json') || Number(request.headers.get('content-length')) > 4096)
      return reply({error:'Некорректная заявка'},400)
    const data = await request.json().catch(() => null)
    if (!data || !/^[a-f0-9-]{36}$/.test(data.key) || typeof data.command !== 'string')
      return reply({error:'Неверный запрос'},400)
    const {key, command, password} = data
    const admin = Boolean(env.ADMIN_KEY && data.login === 'Koko278' && password === env.ADMIN_KEY)
    if (password && !admin) return reply({error:'Неверный логин или пароль'},403)
    const fields = Array.isArray(data.fields) ? data.fields.map(value =>
      typeof value === 'string' ? value.trim().replace(/\s+/g,' ') : '') : []
    for (let attempt=0; attempt<6; attempt++) {
      const {version,body} = await env.DB.prepare('SELECT version,body FROM queue WHERE id=1').first()
      const state = JSON.parse(body)
      let message = ''
      if (command !== 'read') {
        if (command === 'join' && state.line.length >= 400) return reply({error:'Очередь заполнена'},409)
        message = processRequest(state,key,admin,command,fields)
        const updated = JSON.stringify(state)
        if (body === updated) return reply({error:message},409)
        const result = await env.DB.prepare('UPDATE queue SET body=?, version=version+1 WHERE id=1 AND version=?')
          .bind(updated,version).run()
        if (!result.meta.changes) continue
      }
      const line = state.line.map(({login,...row}) => ({...row,mine:login===key}))
      return reply({line,paused:state.paused,admin,message,version:version+Number(command!=='read')})
    }
    return reply({error:'Очередь обновляется. Повторите действие.'},409)
  }
}


