// @vitest-environment jsdom
import React from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import VideoDetailPlayer from '#/components/VideoDetailPlayer.tsx'
import YoutubePlayer from '#/components/YoutubePlayer.tsx'
import { AdminVideoMediaPreview } from '#/components/admin/AdminVideoMediaPreview.tsx'

const SAMPLE_VIDEO_URL =
  'https://v.bsstudio.hu/bss_vagott_web_16a9_HD/high_quality/sample_hq_HD.mp4'
const SAMPLE_LQ_URL =
  'https://v.bsstudio.hu/bss_vagott_web_16a9_HD/low_quality/sample_lq.mp4'
const SAMPLE_THUMBNAIL_URL =
  'https://v.bsstudio.hu/bss_vagott_web_16a9_HD/thumbnail/sample_tn.png'
const SAMPLE_KEYFRAME_URL =
  'https://v.bsstudio.hu/bss_vagott_web_16a9_HD/keyframe/sample_lq.png'
const SAMPLE_EMBED_URL = 'https://www.youtube-nocookie.com/embed/aBcDeFgHiJk'

const BASE_PREVIEW_PROPS = {
  videoId: 'video-42',
  title: 'Archív riport',
  videoUrl: null as string | null,
  hqUrl: null as string | null,
  lqUrl: null as string | null,
  thumbnailUrl: null as string | null,
  keyframeUrl: null as string | null,
  embedUrl: null as string | null,
}

let fetchMock: ReturnType<typeof vi.fn<typeof fetch>>

beforeEach(() => {
  fetchMock = vi
    .fn<typeof fetch>()
    .mockResolvedValue(new Response(null, { status: 204 }))
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('VideoDetailPlayer countView', () => {
  it('counts a view on play when countView is omitted', () => {
    const { container } = render(
      React.createElement(VideoDetailPlayer, {
        videoId: 'vid-123',
        videoUrl: SAMPLE_VIDEO_URL,
        title: 'Teszt videó',
      }),
    )

    const video = container.querySelector('video')
    expect(video).not.toBeNull()

    fireEvent.play(video!)

    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock).toHaveBeenCalledWith('/api/videos/vid-123/view', {
      method: 'POST',
    })
  })

  it('does not count a view on play when countView is false', () => {
    const { container } = render(
      React.createElement(VideoDetailPlayer, {
        videoId: 'vid-123',
        videoUrl: SAMPLE_VIDEO_URL,
        title: 'Teszt videó',
        countView: false,
      }),
    )

    const video = container.querySelector('video')
    expect(video).not.toBeNull()

    fireEvent.play(video!)

    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('YoutubePlayer countView', () => {
  it('loads the iframe and counts a view on click when countView is omitted', () => {
    const { container } = render(
      React.createElement(YoutubePlayer, {
        videoId: 'yt-123',
        embedUrl: SAMPLE_EMBED_URL,
        posterUrl: 'https://i.ytimg.com/vi/aBcDeFgHiJk/hqdefault.jpg',
        title: 'YouTube teszt',
      }),
    )

    const playButton = screen.getByRole('button', {
      name: 'Lejátszás: YouTube teszt',
    })
    fireEvent.click(playButton)

    const iframe = container.querySelector('iframe')
    expect(iframe).not.toBeNull()
    expect(iframe?.getAttribute('src')).toContain(SAMPLE_EMBED_URL)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock).toHaveBeenCalledWith('/api/videos/yt-123/view', {
      method: 'POST',
    })
  })

  it('loads the iframe without counting a view on click when countView is false', () => {
    const { container } = render(
      React.createElement(YoutubePlayer, {
        videoId: 'yt-123',
        embedUrl: SAMPLE_EMBED_URL,
        posterUrl: 'https://i.ytimg.com/vi/aBcDeFgHiJk/hqdefault.jpg',
        title: 'YouTube teszt',
        countView: false,
      }),
    )

    const playButton = screen.getByRole('button', {
      name: 'Lejátszás: YouTube teszt',
    })
    fireEvent.click(playButton)

    const iframe = container.querySelector('iframe')
    expect(iframe).not.toBeNull()
    expect(iframe?.getAttribute('src')).toContain(SAMPLE_EMBED_URL)
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('AdminVideoMediaPreview', () => {
  it('renders the YouTube preview player without counting views when embedUrl is set', () => {
    const { container } = render(
      React.createElement(AdminVideoMediaPreview, {
        ...BASE_PREVIEW_PROPS,
        embedUrl: SAMPLE_EMBED_URL,
        thumbnailUrl: 'https://i.ytimg.com/vi/aBcDeFgHiJk/mqdefault.jpg',
        keyframeUrl: 'https://i.ytimg.com/vi/aBcDeFgHiJk/hqdefault.jpg',
      }),
    )

    expect(screen.getByRole('heading', { name: /Előnézet/i })).toBeTruthy()

    const playButton = container.querySelector(
      'button[aria-label="Lejátszás: Archív riport"]',
    )
    expect(playButton).not.toBeNull()

    fireEvent.click(playButton!)

    expect(container.querySelector('iframe')).not.toBeNull()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('renders the server MP4 player without counting views when embedUrl is null and videoUrl is set', () => {
    const { container } = render(
      React.createElement(AdminVideoMediaPreview, {
        ...BASE_PREVIEW_PROPS,
        videoUrl: SAMPLE_VIDEO_URL,
        hqUrl: SAMPLE_VIDEO_URL,
        lqUrl: SAMPLE_LQ_URL,
        thumbnailUrl: SAMPLE_THUMBNAIL_URL,
        keyframeUrl: SAMPLE_KEYFRAME_URL,
      }),
    )

    expect(screen.getByRole('heading', { name: /Előnézet/i })).toBeTruthy()

    const video = container.querySelector('video')
    expect(video).not.toBeNull()
    expect(video?.getAttribute('src')).toBe(SAMPLE_VIDEO_URL)

    fireEvent.play(video!)

    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('renders an empty-state message when both embedUrl and videoUrl are null', () => {
    const { container } = render(
      React.createElement(AdminVideoMediaPreview, {
        ...BASE_PREVIEW_PROPS,
      }),
    )

    expect(screen.getByRole('heading', { name: /Előnézet/i })).toBeTruthy()
    expect(screen.getByText(/Előnézet nem érhető el/i)).toBeTruthy()
    expect(container.querySelector('video')).toBeNull()
    expect(
      container.querySelector('button[aria-label^="Lejátszás:"]'),
    ).toBeNull()
  })

  it('shows an unsaved media changes notice when hasUnsavedMediaChanges is true', () => {
    render(
      React.createElement(AdminVideoMediaPreview, {
        ...BASE_PREVIEW_PROPS,
        videoUrl: SAMPLE_VIDEO_URL,
        hasUnsavedMediaChanges: true,
      }),
    )

    expect(screen.getByText(/mentés után/i)).toBeTruthy()
  })

  it('does not show the unsaved media changes notice when hasUnsavedMediaChanges is false or omitted', () => {
    const { rerender } = render(
      React.createElement(AdminVideoMediaPreview, {
        ...BASE_PREVIEW_PROPS,
        videoUrl: SAMPLE_VIDEO_URL,
      }),
    )

    expect(screen.queryByText(/mentés után/i)).toBeNull()

    rerender(
      React.createElement(AdminVideoMediaPreview, {
        ...BASE_PREVIEW_PROPS,
        videoUrl: SAMPLE_VIDEO_URL,
        hasUnsavedMediaChanges: false,
      }),
    )

    expect(screen.queryByText(/mentés után/i)).toBeNull()
  })
})
