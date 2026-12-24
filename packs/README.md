# Take packs

Extra takes that don't ship inside the panel, one folder each: `packs/<name>/<name>.sdpack`.
Installers (App-Installer) can offer them; players can also import them by hand.

| Pack                                                         | Takes | What                                                                                                        |
| ------------------------------------------------------------ | ----- | ----------------------------------------------------------------------------------------------------------- |
| [cinematic-flight](cinematic-flight/cinematic-flight.sdpack) | 17    | Cinematic moves for flying footage: corkscrews, swoops, fly-throughs, wheel and propeller shots, view tours |

## Importing one

- **File:** put the `.sdpack` file in the module's `Inbox` folder (App-Installer: "Open takes
  folder"), then in the panel open **Import & share** and import the Inbox.
- **Share code:** a pack also fits in one `SD1.…` line. Paste it into **Share code** in **Import &
  share** and press **Import**.

## Rules

- **Licence:** CC0-1.0, like the built-in takes (the pack and every take in it).
- **Format version:** the oldest released version that holds the pack's takes, so players on the
  current release can import it. Newer panels migrate it.
- **Ids and titles:** unique, and never those of a built-in take (the library would show two of one name).

`scripts/packs.test.ts` checks every pack here (`pnpm test`).
