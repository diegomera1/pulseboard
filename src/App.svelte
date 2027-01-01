<script lang="ts">
  import { ArrowRight, Radio } from '@lucide/svelte'
  import { onMount } from 'svelte'
  import type { Session } from '../shared/protocol'
  import { login, session, short } from './api'
  import Board from './Board.svelte'
  import { clearBoards } from './connection'

  let data = $state<Session>()
  let error = $state('')
  let waiting = $state(false)
  let board = $state('')
  async function start(persona?: string) {
    if (waiting) return
    error = ''
    waiting = true
    try {
      if (persona) await login(persona)
      const result = await session()
      const previous = sessionStorage.getItem('pulse-generation')
      if (!result.actor || result.actor.generation !== previous) clearBoards()
      if (result.actor) sessionStorage.setItem('pulse-generation', result.actor.generation)
      else sessionStorage.removeItem('pulse-generation')
      data = result
      const stored = result.actor ? sessionStorage.getItem(`pulse-active-${result.actor.id}`) : null
      board = result.boards.find((b) => b.id === stored)?.id ?? result.boards[0]?.id ?? ''
    } catch {
      error = 'Unable to reach PulseBoard. Try again.'
    } finally {
      waiting = false
    }
  }
  function select(id: string) {
    if (data?.actor) sessionStorage.setItem(`pulse-active-${data.actor.id}`, id)
    board = id
  }
  onMount(() => {
    void start()
  })
</script>

{#if data?.actor}
  {#key board + data.actor.id}
    <Board
      actor={data.actor}
      members={data.members}
      boards={data.boards}
      {board}
      {select}
      reset={() => {
        data = undefined
        void start()
      }}
    />
  {/key}
{:else}
  <main class="landing">
    <div class="login-intro">
      <div class="brand"><img src="/pulse.svg" alt="" width="39" height="39" />PulseBoard</div>
      <div class="eyebrow"><Radio size={16} /> Operations · Live demo</div>
      <h1>One board.<br />Every <em>cue.</em></h1>
      <p>Keep a crew in sync, even through a lost connection. Pick a demo member to join a workspace.</p>
      <svg viewBox="0 0 490 140" class="waveform" fill="none" aria-hidden="true">
        {#each Array.from({ length: 72 }, (_, i) => i) as i (i)}
          {const h = $derived(5 + Math.abs(Math.cos(i * 0.45) * Math.sin(i * 0.13) * 55))}
          <path
            d={`M${i * 6.7 + 3} ${70 - h}v${h * 2}`}
            stroke={i > 32 ? '#586171' : '#c6f474'}
            stroke-width="3.2"
            stroke-linecap="round"
          />
        {/each}
      </svg>
    </div>
    <section class="profiles">
      {#if error}<p role="alert">{error}</p>
        <button class="plain" onclick={() => start()}>Retry</button>
      {:else if data}
        {#each Array.from(new Set(data.personas.map((p) => p.organization))) as org (org)}
          <h2>{org}</h2>
          {#each data.personas.filter((p) => p.organization === org) as member (member.id)}
            <button class="person" onclick={() => start(member.id)} disabled={waiting}>
              <span class={'avatar ' + member.id}>{short(member.name)}</span><b>{member.name}</b><span
                class="role"
              >
                {member.role}
              </span><ArrowRight size={17} />
            </button>
          {/each}
        {/each}
        <small>Local sessions · Fictional production teams</small>
      {:else}<p role="status">Loading teams…</p>{/if}
    </section>
  </main>
{/if}
