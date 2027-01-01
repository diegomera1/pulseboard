<script lang="ts">
  import { Check, X } from '@lucide/svelte'
  import { onMount, untrack } from 'svelte'
  import {
    asDraft,
    type Card,
    channels,
    type Draft,
    type Member,
    priorities,
    type Stage,
    stageName,
    stages,
  } from '../shared/protocol'

  let {
    item,
    stage,
    members,
    disabled,
    close,
    save,
  }: {
    item?: Card
    stage: Stage
    members: Member[]
    disabled: boolean
    close: () => void
    save: (d: Draft) => void
  } = $props()
  let draft = $state<Draft>(
    untrack(() =>
      item
        ? asDraft(item)
        : {
            status: stage,
            title: '',
            detail: '',
            channel: 'Production',
            priority: 'normal',
            owner: null,
          },
    ),
  )
  let dlg: HTMLDialogElement
  onMount(() => {
    dlg.showModal()
  })
</script>

<dialog
  bind:this={dlg}
  aria-labelledby="edit-title"
  oncancel={(e) => {
    e.preventDefault()
    close()
  }}
>
  <div class="modal-head">
    <h2 id="edit-title">{item ? 'Card #' + item.number : 'New card'}</h2>
    <button class="icon" aria-label="Close editor" onclick={close}><X /></button>
  </div>
  <form
    onsubmit={(e) => {
      e.preventDefault()
      if (!disabled && draft.title.trim().length >= 3) save({ ...draft, title: draft.title.trim() })
    }}
  >
    <label>
      Title<input
        required
        minlength={3}
        maxlength={100}
        bind:value={draft.title}
        {disabled}
        placeholder="What needs to happen?"
      />
    </label>
    <label>
      Details<textarea
        rows="4"
        maxlength={700}
        bind:value={draft.detail}
        {disabled}
        placeholder="Optional instructions for the crew"></textarea>
    </label>
    <div class="pair">
      <label>
        Status<select bind:value={draft.status} {disabled}>
          {#each stages as s}<option value={s}>{stageName[s]}</option>{/each}
        </select>
      </label>
      <label>
        Channel<select bind:value={draft.channel} {disabled}>
          {#each channels as name}<option value={name}>{name}</option>{/each}
        </select>
      </label>
      <label>
        Assigned to<select bind:value={draft.owner} {disabled}>
          <option value={null}>
            Unassigned
          </option>{#each members.filter((m) => m.role !== 'viewer') as person}<option value={person.id}>
              {person.name}
            </option>{/each}
        </select>
      </label>
      <label>
        Priority<select bind:value={draft.priority} {disabled}>
          {#each priorities as name}<option value={name}>{name}</option>{/each}
        </select>
      </label>
    </div>
    <div class="modal-actions">
      <small>{item ? 'Version ' + item.version : 'Local workspace'}</small>
      <button type="button" class="plain" onclick={close}>{disabled ? 'Close' : 'Cancel'}</button>
      {#if !disabled}<button type="submit" class="primary" disabled={draft.title.trim().length < 3}>
          <Check />{item ? 'Save changes' : 'Create card'}
        </button>{/if}
    </div>
  </form>
</dialog>
