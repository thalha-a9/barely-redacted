# The film

34 seconds, in two shapes: 1920x1080 and 1080x1920. Sound effects only, no music.

`film.html` draws any moment of the film from its time in seconds. `render.mjs` takes four pictures for each
frame and blends them, which gives the motion blur. `sound.py` makes every sound from noise and short knocks.

```
pip install numpy scipy
export FFMPEG=ffmpeg
node film/render.mjs 1920 1080 wide.mp4
python film/sound.py sound.wav
ffmpeg -i wide.mp4 -i sound.wav -c:v copy -c:a aac -b:a 256k film-wide.mp4
```

One film takes a few minutes to draw. For the phone shape, use `1080 1920`. Set `CHROMIUM` if your browser is
somewhere else. The memo, the office and Kevin are made up.
