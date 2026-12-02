# Desktop data locations

The Manager, Build and Docs companions have separate profile and export locations. In **Settings**, open **Data locations**. Choose a parent folder and the companion creates its own named child there. The current location stays active until the next normal launch. **Reset to default** selects the original location for the next launch. Existing files stay where they are. The export location is the default downloads directory; a tool that explicitly asks for a different destination uses that destination instead.

Launch any companion with `--workspace-folder "C:\Labs\Example"` to use an existing folder as the parent for a separate set of desktop profiles, export folders and reminder preferences. This switch changes desktop storage, not the VM state root. School mode continues to use the installation's shared record. A profile containing protected safety state cannot change profile location. Do not use a different profile to recover a locked account.

The chooser does not copy browser storage, passwords, virtual disks or arbitrary documents. Automatic migration and local history are not available in this version.
