# Terminal UI review

## Visual review

Before editing, reproduce the reported task in the full [terminal application](../src/ui/App.ts). Record the terminal dimensions, input and visible problem. Use representative listings and synthetic credentials. Keep secrets and personal data out of captures.

- [ ] Compare the same task before and after the change at the reported size, a narrow size and a wide size. Inspect the rendered screen yourself. Check populated, empty, pending and error states when the change affects them.
- [ ] Read from the status line through the controls to the table. Check the starting column of each heading against its values. Try long labels, wrapped controls and a short viewport. Verify contrast, focus and alignment in the terminal.
- [ ] Exercise the actual keyboard sequence. Move past both visible edges, resize, apply a choice, then reopen and cancel. Check that overflow is visible, the active item stays reachable and focus returns to the intended control. Compare counts and page indicators with the records on screen.
- [ ] For [setup](../src/ui/Setup.ts), follow each affected choice into the resulting screen. Verify that pasted keys remain masked and that the source and any error are clear. Check whether a message repeats or obscures the next action.

## Interaction and state

Trace the displayed value to its service or atom. When input can change during a pending read, edit it again before completion. Verify that the latest choice controls the result and that refreshes preserve focus. Compare custom selection, scrolling and sizing logic with the installed controls' documented behavior.

Use the [terminal tests](../src/ui/main.test.ts) to reproduce interactions. Record a [decision](be-review.md#decision) for each affected view with its dimensions, action and visible result. A passing assertion cannot establish contrast or alignment. Missing visual evidence blocks approval. Apply the [shared review](be-review.md#shared-review) to the same change.
