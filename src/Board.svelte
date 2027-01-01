<script lang="ts">
  import {
    Activity,
    ArrowRight,
    CheckCircle,
    ChevronDown,
    CircleDashed,
    Download,
    GripVertical,
    LayoutDashboard,
    LogOut,
    Pause,
    Play,
    Plus,
    Radio,
    RotateCw,
    Search,
    Timer,
    Users,
    X,
  } from '@lucide/svelte'
  import { onMount, untrack } from 'svelte'
  import {
    type Actor,
    type Card,
    type Draft,
    type Member,
    type RecordRow,
    type Stage,
    stageName,
    stages,
  } from '../shared/protocol'
  import { history as activity, clock, logout, report, short } from './api'
  import ConflictDialog from './Conflict.svelte'
  import { connect, preview } from './connection'
  import Editor from './Editor.svelte'

  let {
    actor,
    members,
    board,
    boards,
    select,
    reset,
  }: {
    actor: Actor
    members: Member[]
    board: string
    boards: { id: string; name: string }[]
    select: (board: string) => void
    reset: () => void
  } = $props()
  const link = untrack(() => connect(actor, board, reset))
  const canWrite = $derived(actor.role !== 'viewer')
  const title = $derived(boards.find((b) => b.id === board)?.name ?? '')
  const cards = $derived(preview($link))
  const saved = $derived($link.snapshot.cards)
  const conflicts = $derived($link.conflicts)
  const pending = $derived($link.pending)
  const online = $derived($link.members.reduce((n, m) => n + m.connections, 0))
  const stateLabel = {
    connecting: 'Connecting',
    live: 'Live',
    paused: 'Paused',
    offline: 'Offline',
    revoked: 'Signed out',
  }
  let editor = $state<{ item?: Card; stage: Stage } | null>(null)
  let mode = $state<'board' | 'activity'>('board')
  let query = $state('')
  let myCards = $state(false)
  let drag = $state('')
  let dropTarget = $state('')
  let exporting = $state(false)
  let log = $state<RecordRow[]>([])
  let notice = $state('')
  let error = $state('')
  let confirmExit = $state(false)
  const matching = $derived(
    cards.filter(
      (c) =>
        (!myCards || c.owner === actor.id) &&
        [c.title, c.detail, c.channel, c.number]
          .join(' ')
          .toLowerCase()
          .includes(query.toLowerCase().trim()),
    ),
  )
  const done = $derived(cards.filter((c) => c.status === 'done').length)
  const member = (id: string | null) => members.find((m) => m.id === id)
  const blocked = (id: string) =>
    pending.some((p) => p.id === id) || conflicts.some((c) => c.draft.id === id)
  let noticeTimer: number
  function show(message: string) {
    notice = message
    window.clearTimeout(noticeTimer)
    noticeTimer = window.setTimeout(() => (notice = ''), 4000)
  }
  function create(draft: Draft) {
    if (!editor) return
    const current = editor.item
    if (!link.queue(current?.id ?? crypto.randomUUID(), current?.version ?? 0, draft))
      error = 'Let the previous change finish first.'
    else {
      query = ''
      myCards = false
      mode = 'board'
    }
    editor = null
  }
  function move(id: string, status: Stage) {
    const item = cards.find((c) => c.id === id)
    if (item && item.status !== status && canWrite && !blocked(id)) {
      const { title, detail, owner, priority, channel } = item
      link.queue(item.id, item.version, { title, detail, owner, priority, channel, status })
    }
    drag = ''
    dropTarget = ''
  }
  function zone(node: HTMLElement, stage: Stage) {
    const over = (ev: DragEvent) => {
      if (drag) {
        ev.preventDefault()
        dropTarget = stage
      }
    }
    const drop = (ev: DragEvent) => {
      ev.preventDefault()
      move(drag, stage)
    }
    node.addEventListener('dragover', over)
    node.addEventListener('drop', drop)
    return () => {
      node.removeEventListener('dragover', over)
      node.removeEventListener('drop', drop)
    }
  }
  function beginDrag(ev: DragEvent, c: Card) {
    drag = c.id
    ev.dataTransfer?.setData('text/plain', c.id)
    if (ev.dataTransfer) ev.dataTransfer.effectAllowed = 'move'
  }
  async function exportFile() {
    exporting = true
    error = ''
    try {
      const seq = await report(actor, board)
      show(`Exported the committed snapshot at event ${seq}.`)
    } catch {
      error = 'The export failed. Reconnect and retry.'
    } finally {
      exporting = false
    }
  }
  async function signout() {
    if (pending.length && !confirmExit) {
      confirmExit = true
      return
    }
    try {
      await logout(actor)
      reset()
    } catch {
      error = 'Sign-out could not be confirmed. Reconnect and try again.'
    }
  }
  async function pull() {
    try {
      log = (await activity(board)).events
      error = ''
    } catch {
      error = 'Cannot load activity. Reconnect to refresh.'
    }
  }
  function view(next: 'board' | 'activity') {
    mode = next
    if (next === 'activity') void pull()
  }
  onMount(() => {
    const stop = link.start()
    const timer = window.setInterval(() => {
      if (mode === 'activity' && $link.connection === 'live') void pull()
    }, 3500)
    return () => {
      stop()
      window.clearInterval(timer)
      window.clearTimeout(noticeTimer)
    }
  })
</script>

<svelte:head><title>{title} · PulseBoard</title></svelte:head>
<header class="top">
  <div class="top-inner">
    <div class="brand"><img src="/pulse.svg" alt="" width="35" height="35" />PulseBoard</div>
    <span class="workspace">{actor.organization}</span>
    <div class="head-actions">
      <span class={'network ' + $link.connection} role="status">
        <i></i>{stateLabel[$link.connection]}
      </span>
      <div class="account">
        <span class={'avatar ' + actor.id}>{short(actor.name)}</span><span>
          <b>{actor.name}</b><small>{actor.role}</small>
        </span>
      </div>
      <button
        class="icon"
        type="button"
        aria-label="Switch operator"
        title="Sign out and switch operator"
        onclick={signout}
      >
        <LogOut />
      </button>
    </div>
  </div>
</header>
<main class="operations">
  <div class="heading">
    <div>
      <div class="eyebrow"><Radio size={15} />{title.split(' / ')[1] ?? actor.organization}</div>
      <h1>
        <label class="choose">
          {title.split(' / ')[0]}
          <ChevronDown size={22} />
          <select
            aria-label="Switch board"
            value={board}
            disabled={!!pending.length || !!conflicts.length}
            onchange={(e) => select(e.currentTarget.value)}
          >
            {#each boards as b}<option value={b.id}>{b.name}</option>{/each}
          </select>
        </label>
      </h1>
    </div>
    <div class="tools">
      <div class="presence">
        <div class="members">
          {#each $link.members as person (person.id)}
            {const name = $derived(member(person.id)?.name ?? 'Member')}
            <span class={'avatar ' + person.id} title={name + ' · ' + person.connections}>
              {short(name)}
            </span>
          {/each}
        </div>
        <small>{online} connected</small>
      </div>
      {#if actor.role === 'owner'}<button
          type="button"
          class="plain export"
          disabled={exporting || $link.connection !== 'live' || pending.length > 0}
          onclick={exportFile}
        >
          <Download />Export
        </button>{/if}
      {#if canWrite}<button class="primary" type="button" onclick={() => (editor = { stage: 'queued' })}>
          <Plus />Add card
        </button>{/if}
    </div>
  </div>
  <div class="ribbon">
    <div class="tabs">
      <button type="button" aria-pressed={mode === 'board'} onclick={() => view('board')}>
        <LayoutDashboard />Board
      </button>
      <button type="button" aria-pressed={mode === 'activity'} onclick={() => view('activity')}>
        <Activity />Activity
      </button>
    </div>
    <div class="sync-actions">
      <small class="version">Event {$link.snapshot.seq}</small>
      <button class="pause" type="button" onclick={link.toggle}>
        {#if $link.connection === 'paused'}<Play />Resume sync{:else}<Pause />Pause sync{/if}
      </button>
    </div>
  </div>
  {#if $link.connection !== 'live' || pending.length}
    <div class="notice" role="status">
      <Timer />
      <span>
        {$link.connection === 'live'
          ? 'Saving changes…'
          : $link.connection === 'connecting'
            ? 'Connecting to this board…'
            : 'Changes stay in this tab until you reconnect.'}
        {pending.length} pending
      </span>
      {#if $link.connection === 'offline'}<button class="plain" onclick={link.retry}>
          Reconnect
        </button>{/if}
    </div>
  {/if}
  {#if actor.role === 'viewer'}<div class="notice">
      <Users />Read-only access. Changes appear in real time.
    </div>{/if}
  {#if confirmExit}<div class="notice">
      Signing out clears unsent changes. <button class="plain" onclick={() => (confirmExit = false)}>
        Go back
      </button><button class="plain" onclick={signout}>Discard and sign out</button>
    </div>{/if}
  {#if notice}<p class="notice" role="status">{notice}</p>{/if}
  {#if $link.problem || error}<p role="alert" class="notice warning">
      {$link.problem || error}<button
        class="icon"
        aria-label="Dismiss"
        onclick={() => {
          link.clear()
          error = ''
        }}
      >
        <X />
      </button>
    </p>{/if}
  {#if mode === 'board'}
    <div class="filters">
      <label class="search">
        <Search size={16} /><input
          type="search"
          placeholder="Filter cards…"
          aria-label="Filter cards"
          bind:value={query}
        />
      </label>
      {#if canWrite}<button
          type="button"
          class="personal"
          aria-pressed={myCards}
          onclick={() => (myCards = !myCards)}
        >
          My cards
        </button>{/if}
      <div class="progress">
        <span><CheckCircle size={15} />{done} of {cards.length} done</span><progress
          aria-label="Cards completed"
          max={Math.max(1, cards.length)}
          value={done}
        ></progress>
        <select
          class="jump"
          aria-label="Jump to column"
          onchange={(e) => {
            document
              .getElementById('column-' + e.currentTarget.value)
              ?.scrollIntoView({ block: 'nearest', inline: 'start' })
            e.currentTarget.value = ''
          }}
        >
          <option value="" disabled selected>Jump to…</option>
          {#each stages as name}<option value={name}>{stageName[name]}</option>{/each}
        </select>
      </div>
    </div>
    <div class="lanes">
      {#each stages as stage, i (stage)}
        {const list = $derived(matching.filter((card) => card.status === stage))}
        <section
          id={'column-' + stage}
          class={'lane ' + stage + (stage === dropTarget ? ' target' : '')}
          {@attach (node) => zone(node, stage)}
          aria-label={stageName[stage]}
        >
          <div class="lane-heading">
            <i></i>
            <h2>{stageName[stage]}</h2>
            <span>{list.length}</span>
            {#if canWrite}<button
                class="icon"
                type="button"
                aria-label={'Add card to ' + stageName[stage]}
                onclick={() => (editor = { stage })}
              >
                <Plus />
              </button>{/if}
          </div>
          {#each list as card (card.id)}
            {const name = $derived(member(card.owner)?.name)}
            {const pending = $derived(blocked(card.id))}
            {const next = $derived(stages[i + 1])}
            <article class={['card', { pending }]}>
              <button
                type="button"
                class="card-main"
                draggable={canWrite && !pending}
                ondragstart={(e) => beginDrag(e, card)}
                ondragend={() => {
                  drag = ''
                  dropTarget = ''
                }}
                onclick={() => {
                  editor = { stage, item: card }
                }}
              >
                <span class="metadata">
                  <span class={'channel ' + card.channel}>{card.channel}</span>
                  <span class="serial">{pending ? 'Pending' : '#' + card.number}</span>
                  {#if canWrite && !pending}<GripVertical size={15} />{/if}
                </span>
                <strong>{card.title}</strong>
                <span class="description">{card.detail || 'No description'}</span>
              </button>
              <div class="card-bottom">
                {#if name}<span class={'avatar ' + card.owner} title={name}>
                    {short(name)}
                  </span>{:else}<CircleDashed size={19} />{/if}
                <span class={'priority ' + card.priority}>{card.priority}</span>
                {#if canWrite && next && !pending}<button
                    type="button"
                    class="icon move"
                    aria-label={'Move ' + card.title + ' to ' + stageName[next]}
                    title={'Move to ' + stageName[next]}
                    onclick={() => move(card.id, next)}
                  >
                    <ArrowRight />
                  </button>{/if}
              </div>
            </article>
          {:else}
            <div class="empty">{query || myCards ? 'No matching cards' : 'No cards here'}</div>
          {/each}
        </section>
      {/each}
    </div>
  {:else}
    <section class="activity">
      <div class="modal-head">
        <h2>Activity log</h2>
        <button type="button" class="plain" onclick={pull}><RotateCw />Refresh</button>
      </div>
      <p>Queue deliveries can trail the live board. The latest 150 changes appear here.</p>
      {#each log as record (record.seq)}
        <div class="log-row">
          <span class="serial">{record.seq}</span><span>
            <b>{member(record.actor)?.name}</b>
            {record.operation} “{record.title}”
          </span>
          <span>{stageName[record.state]}</span><time datetime={new Date(record.at).toISOString()}>
            {clock(record.at)}
          </time>
        </div>
      {:else}<p class="empty">No committed changes in this projection yet.</p>{/each}
    </section>
  {/if}
  <footer>
    {saved.length} saved cards · Last sync {$link.lastSync ?? 'pending'} · Local demonstration
  </footer>
</main>
{#if editor}
  <Editor
    {members}
    stage={editor.stage}
    item={editor.item}
    disabled={!canWrite || Boolean(editor.item && blocked(editor.item.id))}
    close={() => (editor = null)}
    save={create}
  />
{:else if conflicts[0]}
  {const conflict = $derived(conflicts[0])}
  {#key conflict.current.version}
    <ConflictDialog {conflict} {members} resolve={(choice) => link.resolve(conflict, choice)} />
  {/key}
{/if}
