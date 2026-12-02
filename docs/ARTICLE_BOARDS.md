# Article boards in Obsidian

From a Markdown note, use **Create and insert Canvas 2D board** to create a board beside the note, or **Insert existing Canvas 2D board** to choose a board already in the vault.

````markdown
```canvas-2d
{"path":"Diagrams/Approval.llc2d","height":420}
```
````

The block stores the vault-relative file path and optional display settings. Drag the bottom grip in Live Preview to change the height. Hold the grip near the bottom of the screen to scroll the note and keep extending the frame. The minimum height is 240 px. The scale and top edge stay fixed as the frame reveals or hides content below.

Select **Adjust framing** to pan with one finger and pinch with two fingers inside the article. On desktop, use the mouse wheel or the plus and minus keys while framing. The toolbar contains three icons: **Fit whole board**, **Cancel framing**, and **Apply framing**. Each article block saves its own camera settings.

Reading view and Live Preview display a read-only preview. Swipe across it to scroll the article. Choose the **Open board** icon to edit the referenced file in a full tab. On desktop, you can also double-click the preview with a mouse. On a tablet or with a pen, use the icon.

In Live Preview, select the trash icon next to **Open board** to remove that block from the note. The board file and other references stay available. Use the note editor's Undo to restore the block.

Use the **Return to article** document icon in the full board header to save and return to the previous article position. The preview refreshes from the saved board.

If a board or containing folder moves through Obsidian, the plugin updates matching references. A missing file leaves the original reference visible for recovery. Restoring the file to the referenced path makes it available again.
