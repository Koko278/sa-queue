const $ = id => document.getElementById(id)
const base = 'https://github.com/Koko278/sa-queue/issues/'
let state, historyOpen = false, admin = false, editing = null
function request(command, body = 'Подтвердите действие кнопкой Create. Вернитесь на сайт после отправки.') {
  const params = new URLSearchParams({title:'SA '+command, body})
  window.open(base+'new?'+params, '_blank', 'noopener')
  $('notice').textContent = 'Подтвердите заявку на GitHub. Обработка обычно занимает несколько десятков секунд. Результат появится в заголовке заявки.'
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
  $('current').textContent = first?.active ? first.name+' · '+first.group : first ? 'Можно начинать сдачу' : 'Пока никого'
  $('ticket').textContent = first ? '№ '+first.id : '№ —'
  $('waiting').textContent = 'В очереди  '+line.length
  $('finished').textContent = 'Завершили  '+(total || 0)
  $('waiting').classList.toggle('selected',!historyOpen)
  $('finished').classList.toggle('selected',historyOpen)
  $('admin').hidden = !admin
  $('signup').hidden = admin
  $('mode').textContent = admin ? '← К записи' : '⚙ Админка'
  $('join').disabled = paused && !editing
  $('controls').replaceChildren()
  action($('controls'),paused?'Открыть запись':'Приостановить запись',paused?'resume':'pause')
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
    add(info,'strong',row.name+' · '+row.group)
    add(info,'small','@'+row.login+'  /  № '+row.id)
    add(info,'p',row.works)
    if (historyOpen) return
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
        form.group.value = row.group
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
  if (rows.length && !historyOpen && !admin) add(list,'p','Управляйте своей записью через GitHub. Изменения подтверждает владелец записи.')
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
  $('join').textContent='Встать в очередь →'
  cancel.hidden=true
  render()
}
$('signup').onsubmit = event => {
  event.preventDefault()
  const form = event.target
  const fields = [form.student, form.group, form.works].map(input => input.value.trim().replace(/\s+/g,' '))
  if (fields.includes('')) return alert('Заполните все поля')
  request(editing?'edit '+editing:'join',fields.join('\n'))
  cancel.onclick()
  historyOpen=false
  render()
}
async function refresh() {
  try {
    const res = await fetch('https://api.github.com/repos/Koko278/sa-queue/issues/1',{cache:'no-cache',signal:AbortSignal.timeout(10000)})
    if (!res.ok) throw Error()
    const {body} = await res.json()
    const updated = JSON.parse(body.split('<!--queue-->')[1].split('<!--end-->')[0])
    if (updated.cursor !== state?.cursor || !state) {
      state = updated
      render()
    }
    $('sync').textContent='Обновлено в '+new Date().toLocaleTimeString('ru')+' · Автообновление раз в 65 секунд'
  } catch {
    $('sync').textContent='Не удалось обновить очередь. Повторим автоматически через минуту.'
    if (!state) $('status').textContent='Нет связи с GitHub'
  }
}
refresh()
setInterval(refresh,65000)
