# Noah

Noah is a window on a [Digital Mind](https://github.com/gellsmore-svg/Abigail). It opens in your browser and presents the mind's records, rather than keeping a second copy of them.

**[Download the Digital Mind package](https://github.com/gellsmore-svg/Noah/releases)** for Windows, Linux or WSL. The package includes Noah, Abigail and their suppliers. See the chosen release's notes for supported capabilities, installation and upgrade instructions. The [Noa](https://github.com/gellsmore-svg/Noa/tree/main/distribution) repository builds it.

Noah provides:

- **Overview**: which mind is open, whether its parts are there, and at a glance what it understands and attends to, what is
  suggested to you, what you have undertaken, what waits for evidence, and what changed lately.
- **The mind**: what is understood, what is not settled, how understanding has changed, and what the work is for.
- **Work**: what Abigail suggests to you, what you have undertaken, what Abigail does, and what is done together. You can see
  what is waiting, what has a result to be judged, and what needs to be looked at again, and why.
- **Relations**: one thing at a time, with what it comes from and what comes of it. Follow a relation, hide the kinds you do not
  need, and go back along the way you came.
- **Exchange**: the conversations that came from other assistants and what Abigail made of each, what waits in the folder, and
  briefings. You read a briefing before it leaves, and exactly what you read is what is sent.

Noah keeps nothing. Memories belong to Abigail and tasks to Jethro. Noah asks them each time you look, and what you answer or
put right goes to them in your words. Everything Noah shows can also be reached with the `abigail` command.

![Following what one estimate rests on, and what came of it](docs/pictures/noah-relations.png)

## Start

Noah comes with the Digital Mind distribution, together with Abigail. Once that is installed:

```bash
noah
noah --mind work
```

It prints an address, opens it in your browser, and runs until you press Ctrl-C. Two can be open at once, one for each mind.
`--no-browser` only prints the address. To work on Noah itself, install it in the environment where Abigail is installed.

If Abigail did something badly, or well, choose **Something to report**. The report stays on this machine, and changes nothing that
is remembered. `abigail reports` writes the reports out for you to pass on.

## What to know

- It listens only on this machine, and only the page opened from the printed address can read or act. Anyone who can use your
  account on this machine can open the mind without Noah.
- It acts as the person that the mind was set up for. A mind has one audience: whoever can open it sees all of it.
- Noah loads nothing from the internet.
- `Noa`, without the h, is a different project that sets up runtimes.

[How it is built](docs/design.md) says how another component can be shown here too.
