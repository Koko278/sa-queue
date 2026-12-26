const $ = id => document.getElementById(id)
const endpoint = 'https://sa-queue-koko278.sa-queue-koko278.workers.dev'
const key = localStorage.getItem('sa-owner') || crypto.randomUUID()
localStorage.setItem('sa-owner',key)
let state = null, historyOpen = false, admin = false, editing = null
let login = '', password = '', busy = false
async function request(command,fields=[]) {
  if (busy) {
    if (command !== 'read') $('notice').textContent='Идёт обновление. Повторите через секунду.'
    return false
  }
  busy=true
  if (command !== 'read') $('notice').textContent='Сохраняем…'
  try {
    const response = await fetch(endpoint,{
      method:'POST',
      headers:{'Content-Type':'application/json'},
      body:JSON.stringify({key,command,fields,password,login}),
      signal:AbortSignal.timeout(12000)
    })
    const result = await response.json()
    if (!response.ok) {
      if (response.status === 403) password=''
      $('notice').textContent=result.error
      return false
    }
    if (result.admin && !password) return false
    if (!state || result.version !== state.version || state.admin !== result.admin) {
      state=result
      render()
    }
    if (result.message) $('notice').textContent=result.message
    $('sync').textContent='Обновлено в '+new Date().toLocaleTimeString('ru')+' · Обновляется каждые 8 секунд'
    return true
  } catch {
    $('sync').textContent='Нет связи. Повторим через 8 секунд.'
    if (!state) $('status').textContent='Нет связи'
    if (command !== 'read') $('notice').textContent='Проверьте очередь после восстановления связи.'
    return false
  } finally {
    busy=false
  }
}
$('auth').onsubmit = async event => {
  event.preventDefault()
  login=$('login').value.trim()
  password=$('code').value.trim()
  $('code').value=''
  if (await request('read')) $('notice').textContent=state.admin?'Доступ администратора открыт':'Введите логин и пароль'
}
$('logout').onclick = () => {
  login=password=''
  state.admin=false
  admin=false
  $('notice').textContent='Вы вышли из админки'
  render()
}
function add(parent, tag, content, style='') {
  const el = document.createElement(tag)
  el.textContent = content
  el.className = style
  parent.append(el)
  return el
}
function action(parent, title, command, style='') {
  const button = add(parent,'button',title,style)
  button.onclick = () => request(command)
}
function render() {
  if (!state) return
  const {line, done, paused, total} = state
  const first = line[0]
  $('status').textContent = paused ? 'Запись на паузе' : 'Запись открыта'
  $('status').className = paused ? 'paused' : 'open'
  $('current').textContent = first?.active ? first.name : first ? 'Можно начинать сдачу' : 'Пока никого'
  $('ticket').textContent = first ? '№ '+first.id : '№ —'
  $('waiting').textContent = 'В очереди  '+line.length
  $('finished').textContent = 'Завершили  '+(total || 0)
  $('waiting').classList.toggle('selected',!historyOpen)
  $('finished').classList.toggle('selected',historyOpen)
  $('admin').hidden = !admin
  $('signup').hidden = admin
  $('mode').textContent = admin ? '← К записи' : 'Админка'
  const mine = line.find(row => row.mine)
  $('join').disabled = !editing && (paused || Boolean(mine))
  if (!editing) $('join').textContent = mine ? 'Вы в очереди · № '+mine.id : paused ? 'Запись на паузе' : 'Встать в очередь'
  $('controls').replaceChildren()
  $('auth').hidden = state.admin
  $('logout').hidden = !state.admin
  if (state.admin) action($('controls'),paused?'Открыть запись':'Приостановить запись',paused?'resume':'pause')
  const list = $('list')
  list.replaceChildren()
  const rows = historyOpen ? done : line
  if (!rows.length) {
    const empty = add(list,'div','','empty')
    add(empty,'strong',historyOpen?'Завершённых сдач пока нет':'Очередь свободна')
    if (!historyOpen) add(empty,'p','Запишитесь первым, чтобы начать сдачу.')
  }
  rows.forEach((row,i) => {
    const card = add(list,'article','')
    add(card,'span',historyOpen?'✓':String(i+1).padStart(2,'0'),'num')
    const info = add(card,'div','')
    add(info,'strong',row.name)
    add(info,'small',(row.mine?'Ваша запись · ':'')+'№ '+row.id)
    add(info,'p',row.works)
    if (historyOpen || !(row.mine || (admin && state.admin))) return
    const buttons = add(info,'div','','buttons')
    if (row.active) {
      action(buttons,'Завершить сдачу','finish '+row.id,'primary')
      action(buttons,'Отменить вызов','return '+row.id)
    } else {
      if (!i) action(buttons,admin?'Вызвать':'Начать сдачу','call '+row.id,'primary')
      if (line[i+1]) {
        action(buttons,'Пропустить '+line[i+1].name+' вперёд','pass '+row.id+' '+line[i+1].id)
        if (i+2 < line.length) action(buttons,'В конец','last '+row.id)
      }
    }
    if (!admin) {
      add(buttons,'button','Изменить').onclick = () => {
        editing = row.id
        const form = $('signup')
        form.student.value = row.name
        form.works.value = row.works
        form.querySelector('h2').textContent = 'Изменить запись № '+editing
        $('join').textContent = 'Сохранить изменения'
        $('join').disabled = false
        $('cancel').hidden = false
        form.works.focus()
      }
    }
    action(buttons,admin?'Удалить':'Выйти','leave '+row.id,'danger')
  })

  if (historyOpen && total > done.length) add(list,'p','Показаны последние 100 сдач.')
}
$('waiting').onclick = () => { historyOpen=false; render() }
$('finished').onclick = () => { historyOpen=true; render() }
$('mode').onclick = () => { admin=!admin; historyOpen=false; render() }
const cancel = add($('signup'),'button','Отменить изменения')
cancel.id = 'cancel'
cancel.type = 'button'
cancel.hidden = true
cancel.onclick = () => {
  editing=null
  $('signup').reset()
  $('signup').querySelector('h2').textContent='Встать в очередь'
  $('join').textContent='Встать в очередь'
  cancel.hidden=true
  render()
}
$('signup').onsubmit = async event => {
  event.preventDefault()
  const form = event.target
  const fields = [form.student, form.works].map(input => input.value.trim().replace(/\s+/g,' '))
  if (fields.includes('')) return alert('Заполните все поля')
  if (!await request(editing?'edit '+editing:'join',fields)) return
  cancel.onclick()
  historyOpen=false
  render()
}


request('read')
setInterval(() => {
  if (!document.hidden) request('read')
},8000)
document.addEventListener('visibilitychange',() => {
  if (!document.hidden) request('read')
})
