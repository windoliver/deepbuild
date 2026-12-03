# @deepbuild/checks-exposure

## What it is for

The `exposure` check kind (#1528; design: Checks for work beyond code, Exposure): the checks a person wouldn't know to ask for when work goes public or holds other people's data. A `check.kind@1` plug-in under #68's rules, with no model. On the app's own address it reads what's served (each page, the scripts it loads or preloads and those they import, and their source maps) for secret-shaped strings and private keys, calls every route as a stranger with no sign-in (anything off the public list must refuse), signs in the test accounts, and has each account try to read and change the others' rows with the body their owner's own read returned. Given a Postgres address and the role the public uses, it signs in over Postgres's own protocol and reads every table, view and foreign table that role can reach, leaving out those an extension installed, through its own grants or a role it belongs to: a table with no row rules, one it may empty with `TRUNCATE`, a view that reads as its owner, a materialized view or foreign table, a role that skips the rules (a superuser or a bypass), or a permissive rule for that role, on a command it's granted and with no restrictive rule beside it whose own `USING` limits the rows read, whose `USING` is the literal `true` fails, naming the table. A role that reaches no table at all is blocked, since nothing was read. A step it can't do (a page it can't read, a route it can't reach or that answers 5xx, a sign-in that fails, an account that owns no row, a row its owner can't read and write back, a database it can't sign in to, a role it doesn't have or that reaches nothing) is blocked, naming the step, and the run is `missing`, which the core reads as BLOCKED: never a pass on the steps it could reach. Its kit carries the planted faults it catches and the planted runner `passes-what-it-reached`.

Around the check, with no model and no question: `exposureJoins` reads a #1342 brief and joins the check when a line in your words says the work goes public or holds other people's data (a line that says it never goes online doesn't count); `judgeFlow` fails a flow at the first step that publishes before an exposure check passed; `changeChecks` turns a person's removal of the check into one authority ask and refuses an agent's, keeping the check either way.

## Where new code goes

- `src/index.ts`: the fill (`exposureFill`), its budget, the kit (`exposureKit`) and `register(deep)`.
- `src/run.ts`: one run's steps; `src/project.ts`: joining a project's checks, the publish hold and the removal ask; `src/postgres.ts`: the Postgres sign-in and simple query; `src/kit.ts`: the kit, with its own fixture app on `127.0.0.1`; `src/types.ts`: the shapes.
- The acceptance suite is `tests/acceptance/1528`, never edited.

## What it may import

A plug-in on the core: only `@deepbuild/conformance`, `@deepbuild/briefs` (its `Brief` type) and `node:` built-ins, through their public entries. It never imports the record, the hub, the CLI or the app.

## Deviations

The stored-files step is not here yet; #1528 lists it as open. The database step reads Postgres only, over a connection without SSL, so it's for a database on this machine or a private network: an address that asks for SSL (`sslmode` other than `disable`, `allow` or `prefer`, or `ssl` set) blocks, and it never sends a password in clear text to a host other than this machine. It doesn't yet catch three ways past the rules: a `USING` that is always true without being the literal `true` (`1 = 1`, `true OR ...`), a public role that owns the table while its rules aren't forced, and a rule whose `WITH CHECK` alone is always true. Each needs a PostgreSQL test, and the unit lane has no PostgreSQL; only the acceptance suite, alone by its lane.json, starts one. The hub doesn't call `exposureJoins`, `judgeFlow` or `changeChecks` yet: the record's project checks, a held publish and the ask card are its side.
