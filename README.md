# Echo Pets

Pick a cat or a dog, tap **Talk**, and say a few words. Tap **Done** to hear your recording in the pet's voice, or let the pet repeat it automatically after ten seconds. Switch pets and tap **Replay** to hear the same clip in the other voice.

Open **Customize voice** to make the pitch higher or lower while keeping the same clip length, or make the tone muffled or bright. Use **Replay** to hear your changes. Your browser saves separate settings for Mochi and Biscuit. **Reset voice** restores the selected pet's original sound.

Recordings stay in memory in your browser. The microphone is released after each recording. Reloading or closing the page clears the clip.

[Play Echo Pets](https://red-eyed.github.io/echo-pets/)

## Development

Run `npm ci` and `npm run dev` on Node 24. The browser needs microphone permission on localhost or HTTPS. Run `npm run build` to type-check and build the GitHub Pages site to `dist/`.
