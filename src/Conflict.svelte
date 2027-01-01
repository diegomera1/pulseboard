<script lang="ts">
  import { AlertTriangle } from '@lucide/svelte'
  import { onMount } from 'svelte'
  import { type Member, stageName } from '../shared/protocol'
  import type { Conflict } from './connection'

  let {
    conflict,
    members,
    resolve,
  }: { conflict: Conflict; members: Member[]; resolve: (choice: boolean) => void } = $props()
  let dlg: HTMLDialogElement
  onMount(() => dlg.showModal())
</script>

<dialog
  bind:this={dlg}
  class="conflict"
  aria-labelledby="conflict-title"
  oncancel={(e) => e.preventDefault()}
>
  <div class="eyebrow"><AlertTriangle size={16} /> Concurrent change</div>
  <h2 id="conflict-title">This card changed while you were editing.</h2>
  <p>Review both copies. Applying yours replaces all editable fields against the version shown.</p>
  <div class="compare">
    {#each [conflict.current, conflict.draft.card] as version, i}
      <article>
        <small>{i === 0 ? 'Current · v' + conflict.current.version : 'Your edit'}</small>
        <h3>{version.title}</h3>
        <p>{version.detail || 'No details'}</p>
        <span>{stageName[version.status]} · {version.channel} · {version.priority}</span>
        <span>{members.find((m) => m.id === version.owner)?.name ?? 'Unassigned'}</span>
      </article>
    {/each}
  </div>
  <div class="modal-actions">
    <button type="button" class="plain" onclick={() => resolve(false)}>Keep current</button>
    <button type="button" class="primary" onclick={() => resolve(true)}>Apply my edit</button>
  </div>
</dialog>
