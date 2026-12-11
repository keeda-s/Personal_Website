"use client"

import { useState, useRef, useEffect } from "react"

const tracks = [
  {
    title: "Return to your Center (1 hour handpan music)",
    artist: "Malte Marten",
    file: "/music/Return to your Center (1 hour handpan music)  Malte Marten.mp3",
  },
  { title: "Surrenderism", artist: "Jon Kennedy", file: "/music/Jon Kennedy- Surrenderism.mp3" },
  { title: "Highness (Superlover Remix)", artist: "Tube & Berger, In.deed", file: "/music/Tube & Berger, In.deed - Highness (Superlover Remix).mp3" },
]

export function MusicPlayer() {
  const [isPlaying, setIsPlaying] = useState(false)
  const [currentTrack, setCurrentTrack] = useState(0)
  const audioRef = useRef<HTMLAudioElement>(null)

  const togglePlay = () => {
    const audio = audioRef.current

    if (audio) {
      if (isPlaying) {
        audio.pause()
        setIsPlaying(false)
      } else {
        audio.play().then(() => {
          setIsPlaying(true)
        }).catch(() => {
          setIsPlaying(false)
        })
      }
    }
  }

  const nextTrack = () => {
    setCurrentTrack((prev) => (prev + 1) % tracks.length)
    setIsPlaying(false)
  }

  useEffect(() => {
    if (audioRef.current && isPlaying) {
      audioRef.current.play().catch(() => {
        setIsPlaying(false)
      })
    }
  }, [currentTrack, isPlaying])

  return (
    <div className="fixed bottom-[18px] right-[clamp(2.25rem,6vw,4.5rem)] z-50">
      <audio ref={audioRef} src={tracks[currentTrack].file} onEnded={nextTrack} />

      <button
        type="button"
        onClick={togglePlay}
        aria-pressed={isPlaying}
        className="quiet-link flex items-center gap-2.5 bg-transparent py-3.5"
      >
        <span className="h-px w-3.5 bg-current" aria-hidden="true" />
        {isPlaying ? "Sound on" : "Sound off"}
      </button>
    </div>
  )
}
