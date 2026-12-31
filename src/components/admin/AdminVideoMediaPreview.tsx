'use client'

import VideoDetailPlayer from '#/components/VideoDetailPlayer.tsx'
import YoutubePlayer from '#/components/YoutubePlayer.tsx'

export interface AdminVideoMediaPreviewProps {
  videoId: string
  title: string
  videoUrl: string | null
  hqUrl: string | null
  lqUrl: string | null
  thumbnailUrl: string | null
  keyframeUrl: string | null
  embedUrl: string | null
  hasUnsavedMediaChanges?: boolean
}

export function AdminVideoMediaPreview({
  videoId,
  title,
  videoUrl,
  hqUrl,
  lqUrl,
  thumbnailUrl,
  keyframeUrl,
  embedUrl,
  hasUnsavedMediaChanges = false,
}: Readonly<AdminVideoMediaPreviewProps>) {
  return (
    <section className="space-y-2">
      <h3 className="text-sm font-bold text-(--bss-text)">Előnézet</h3>
      {hasUnsavedMediaChanges && (
        <p className="text-xs text-(--orange)">
          A mentetlen médiaváltozások mentés után jelennek meg az előnézetben.
        </p>
      )}
      <div className="max-w-3xl overflow-hidden rounded border border-(--nav-border-b) bg-black">
        {embedUrl !== null ? (
          <YoutubePlayer
            key={`${videoId}-${embedUrl}`}
            videoId={videoId}
            embedUrl={embedUrl}
            posterUrl={keyframeUrl}
            title={title}
            countView={false}
          />
        ) : videoUrl !== null ? (
          <VideoDetailPlayer
            key={`${videoId}-${videoUrl}-${hqUrl ?? ''}-${lqUrl ?? ''}`}
            videoId={videoId}
            videoUrl={videoUrl}
            hqUrl={hqUrl}
            lqUrl={lqUrl}
            posterUrl={keyframeUrl ?? thumbnailUrl}
            title={title}
            countView={false}
          />
        ) : (
          <p className="p-6 text-center text-sm text-white/80">
            Előnézet nem érhető el — adj meg és ments el egy videóforrást.
          </p>
        )}
      </div>
    </section>
  )
}
