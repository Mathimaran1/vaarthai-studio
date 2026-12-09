from routers.export import frame_active
from services.ffmpeg_service import gain_filter


def test_rotation_opacity_crop_need_the_compositor():
    for f in ({"rotation": 5}, {"opacity": 0}, {"cropL": 0.1}):
        assert frame_active(f)
    assert not frame_active({"opacity": 1, "rotation": 0})


def test_clip_gain_filter():
    assert gain_filter({}) == "" and gain_filter({"volume": 1.0}) == ""
    assert gain_filter({"volume": 0.5}) == ",volume=0.500"
