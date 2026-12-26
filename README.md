# Blind Cab

Too many cab IRs? Pick one blind.

**[Try it](https://glinnt.github.io/blind-cab/)**

![Two speakers marked A and B. A is playing.](docs/match.png)

Drop in your impulse responses. They play two at a time (four at a time in the early rounds if you have more than 16) and you keep choosing the one you like until one wins.

- **Equally loud.** Louder usually sounds better, so every IR is matched with the ITU-R BS.1770 loudness measure.
- **Names hidden** until the end.
- **"Was I just guessing?"** plays the last two again, shuffled, five times. If you can't pick the same one twice, use either and go play.
- Play a built-in riff or your own recording through them. The riffs are played with real recorded guitar notes from [FreePats](https://freepats.zenvoid.org/ElectricGuitar/clean-electric-guitar.html) (public domain).
- Nothing is uploaded. It all runs in your browser.

It's a plain web page with nothing to build. Test it with `node --test test.js`.

Copyright 2026 GLINNT. Free to use and change under the [Apache License 2.0](LICENSE), as long as the copyright notice stays.
