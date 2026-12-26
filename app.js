const $ = id => document.getElementById(id)
const endpoint = 'https://sa-queue-koko278.sa-queue-koko278.workers.dev'
const key = localStorage.getItem('sa-owner') || crypto.randomUUID()
localStorage.setItem('sa-owner',key)
const admin = Boolean($('auth'))
let state = null, editing = null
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
if (admin) {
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
    $('notice').textContent='Вы вышли из админки'
    render()
  }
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
  button.onclick = () => {
    if (command.startsWith('finish ') && !confirm('Завершить сдачу для «'+parent.parentElement.querySelector('strong').textContent+'»?')) return
    request(command)
  }
}
async function leave(row) {
  const title = admin ? 'Удалить запись «'+row.name+'»?' : 'Снять с очереди запись «'+row.name+'»? При повторной записи она попадёт в конец.'
  if (!confirm(title)) return
  if (await request('leave '+row.id) && !admin && (row.mine || editing?.id === row.id)) {
    $('cancel').onclick()
    $('notice').textContent='Запись «'+row.name+'» снята с очереди'
  }
}
function render() {
  if (!state) return
  const {line, paused} = state
  const first = line[0]
  $('status').textContent = paused ? 'Запись на паузе' : 'Запись открыта'
  $('status').className = paused ? 'paused' : 'open'
  $('current').textContent = first?.active ? first.name : first ? 'Можно начинать сдачу' : 'Пока никого'
  $('ticket').textContent = first?.active ? 'Сдача' : paused ? 'Пауза' : 'Открыто'
  if (editing && !line.some(row => row.id === editing.id)) {
    $('cancel').onclick()
    $('notice').textContent='Этой записи уже нет в очереди'
    return
  }
  $('waiting').textContent = 'В очереди  '+line.length
  if (admin) {
    $('controls').replaceChildren()
    $('auth').hidden = state.admin
    $('logout').hidden = !state.admin
    if (state.admin) action($('controls'),paused?'Открыть запись':'Приостановить запись',paused?'resume':'pause')
  } else {
    const mine = line.find(row => row.mine)
    $('personal').hidden = !mine || Boolean(editing)
    $('signup').hidden = Boolean(mine) && !editing
    if (mine) {
      $('position').textContent = mine.name+' · '+(mine.active ? 'Сейчас сдаёте' : 'Место в очереди: '+(line.indexOf(mine)+1))
      $('leave').onclick = () => leave(mine)
    }
    $('join').disabled = !editing && (paused || Boolean(mine))
    if (!editing) $('join').textContent = paused ? 'Запись на паузе' : 'Встать в очередь'
  }
  const list = $('list')
  list.replaceChildren()
  const rows = line
  if (!rows.length) {
    const empty = add(list,'div','','empty')
    add(empty,'strong','Очередь свободна')
    if (!admin) add(empty,'p','Запишитесь первым, чтобы начать сдачу.')
  }
  rows.forEach((row,i) => {
    const card = add(list,'article','')
    add(card,'span',String(i+1).padStart(2,'0'),'num')
    const info = add(card,'div','')
    add(info,'strong',row.name)
    if (row.mine && !admin) add(info,'small','Ваша запись')
    add(info,'p',row.works)
    if (admin && !state.admin) return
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
        editing = row
        const form = $('signup')
        form.student.value = row.name
        form.works.value = row.works
        form.querySelector('h2').textContent = 'Изменить запись · '+row.name
        $('join').textContent = 'Сохранить изменения'
        $('join').disabled = false
        $('cancel').hidden = false
        render()
        form.works.focus()
      }
    }
    add(buttons,'button',admin?'Удалить':'Сняться с очереди','danger').onclick = () => leave(row)
  })

}
if (!admin) {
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
    if (editing) fields.push(editing.name,editing.works)
    if (!await request(editing?'edit '+editing.id:'join',fields)) return
    cancel.onclick()
    render()
  }
}

request('read')
setInterval(() => {
  if (!document.hidden) request('read')
},8000)
document.addEventListener('visibilitychange',() => {
  if (!document.hidden) request('read')
})
