import type { Card, Draft } from '../shared/protocol'

export function initial(board: string): Card[] {
  const data: [string, Draft['channel'], Draft['status'], Draft['owner'], Draft['priority'], string][] =
    board === 'studio'
      ? [
          [
            'Confirm the final run sheet',
            'Production',
            'queued',
            'ivy',
            'normal',
            'Share the updated segment order with floor staff.',
          ],
          [
            'Load guest lower thirds',
            'Video',
            'queued',
            'pia',
            'normal',
            'Review spelling with the editorial desk.',
          ],
          [
            'Reset stage lighting',
            'Stage',
            'queued',
            null,
            'low',
            'Check the transition between the opening and interview.',
          ],
          [
            'Mix the audience microphones',
            'Audio',
            'active',
            'luca',
            'urgent',
            'Monitor the audience feed from the control room.',
          ],
          [
            'Review the opening sequence',
            'Video',
            'active',
            'pia',
            'normal',
            'Test the title sequence on the preview monitor.',
          ],
          [
            'Confirm guest arrival',
            'Production',
            'active',
            'ivy',
            'normal',
            'Update the stage manager when the guest arrives.',
          ],
          [
            'Replace the confidence monitor',
            'Stage',
            'blocked',
            'luca',
            'urgent',
            'Waiting for the replacement panel from storage.',
          ],
          [
            'Approve the intermission slate',
            'Video',
            'blocked',
            null,
            'normal',
            'Pending final design review.',
          ],
          [
            'Label wireless channels',
            'Audio',
            'done',
            'luca',
            'normal',
            'All wireless labels are matched to the cue sheet.',
          ],
          [
            'Set the presenter marks',
            'Stage',
            'done',
            'ivy',
            'low',
            'Tape positions checked for the opening sequence.',
          ],
          [
            'Prepare the backup playlist',
            'Production',
            'done',
            'pia',
            'normal',
            'Only silent synthetic test assets.',
          ],
        ]
      : board === 'festival'
        ? [
            [
              'Confirm festival schedule',
              'Production',
              'active',
              'ivy',
              'normal',
              'Check the order of the talks.',
            ],
            [
              'Send stage cues to control',
              'Stage',
              'queued',
              'luca',
              'urgent',
              'Share the final cue list.',
            ],
            ['Inspect the preview feed', 'Video', 'done', 'pia', 'low', 'Check color and framing.'],
          ]
        : [
            [
              'Install gallery placards',
              'Stage',
              'active',
              'arina',
              'urgent',
              'Match each label to the exhibit.',
            ],
            [
              'Set entrance projection',
              'Video',
              'queued',
              'jules',
              'normal',
              'Display the welcome slide.',
            ],
            [
              'Confirm visitor desk roster',
              'Production',
              'done',
              'arina',
              'normal',
              'Assign both front desk shifts.',
            ],
          ]
  return data.map(([title, channel, status, owner, priority, detail], idx) => ({
    id: `example-${idx + 1}`,
    number: 101 + idx,
    title,
    channel,
    status,
    owner,
    priority,
    detail,
    version: 1,
    updated: Date.now() - (idx + 3) * 60000,
  }))
}
