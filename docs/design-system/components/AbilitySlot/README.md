A weapon ability or dodge slot with a cooldown sweep and a locked state.

**Consumer provides:** `icon`, `key` (input hint), `name`, `cooldown` (fraction remaining, 0 = ready), `seconds` (whole seconds left), `ready` (flash the frame for the frame it comes back), `locked`, `size` (`md` 20×20 game px or `sm` 14×14 for dodge).

- The sweep darkens the remaining time clockwise from 12 o'clock; the seconds sit on top in `number` style.
- Locked slots show the lock in `hollow-dusk` with a sunken frame and no key hint.
- M1: slot 1 is Lunge, slots 2-3 are locked.
