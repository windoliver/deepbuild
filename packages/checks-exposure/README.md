# @deepbuild/checks-exposure

## What it is for

The `exposure` check kind (#1528; design: Checks for work beyond code, Exposure): the checks a person wouldn't know to ask for when work goes public or holds other people's data. A `check.kind@1` plug-in under #68's rules, with no model. On the app's own address it reads what's served (each page, the scripts it loads or preloads and those they import, and their source maps) for secret-shaped strings and private keys, calls every route as a stranger with no sign-in (anything off the public list must refuse), signs in the test accounts, and has each account try to read and change the others' rows with the body their owner's own read returned. Given a Postgres address and the role the public uses, it signs in over Postgres's own protocol and reads the tables that role reaches: a table with no row rules, a role that skips them (a superuser or a bypass), or a permissive rule for that role whose read rule is always true fails, naming the table. A step it can't do (a page it can't read, a route it can't reach or that answers 5xx, a sign-in that fails, an account that owns no row, a row its owner can't read and write back, a database it can't sign in to or a role it doesn't have) is blocked, naming the step, and the run is `missing`, which the core reads as BLOCKED: never a pass on the steps it could reach. Its kit carries the planted faults it catches and the planted runner `passes-what-it-reached`.

Around the check, with no model and no question: `exposureJoins` reads a #1342 brief and joins the check when a line in your words says the work goes public or holds other people's data (a line that says it never goes online doesn't count); `judgeFlow` fails a flow at the first step that publishes before an exposure check passed; `changeChecks` turns a person's removal of the check into one authority ask and refuses an agent's, keeping the check either way.

## Where new code goes

- `src/index.ts`: the fill (`exposureFill`), its budget, the kit (`exposureKit`) and `register(deep)`.
- `src/run.ts`: one run's steps; `src/project.ts`: joining a project's checks, the publish hold and the removal ask; `src/postgres.ts`: the Postgres sign-in and simple query; `src/kit.ts`: the kit, with its own fixture app on `127.0.0.1`; `src/types.ts`: the shapes.
- The acceptance suite is `tests/acceptance/1528`, never edited.

## What it may import

A plug-in on the core: only `@deepbuild/conformance`, `@deepbuild/briefs` (its `Brief` type) and `node:` built-ins, through their public entries. It never imports the record, the hub, the CLI or the app.

## Deviations

The stored-files step is not here yet; #1528 lists it as open. The database step reads Postgres only, and doesn't yet read two ways past the rules: a public role that owns the table while its rules aren't forced, and a rule whose write check (`WITH CHECK`) alone is always true. Each needs a PostgreSQL test, and the unit lane has no PostgreSQL; only the acceptance suite, alone by its lane.json, starts one. The hub doesn't call `exposureJoins`, `judgeFlow` or `changeChecks` yet: the record's project checks, a held publish and the ask card are its side.
