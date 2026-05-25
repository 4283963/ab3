let map;
let currentTrack = [];
let currentRoute = null;
let currentPigeon = null;
let animationTimer = null;
let currentIndex = 0;
let isPlaying = false;
let pigeonMarker = null;
let trackLine = null;
let routeLine = null;
let startMarker = null;
let endMarker = null;
let deviationMarker = null;

const PIGEON_ICON = 'data:image/svg+xml,' + encodeURIComponent(`
<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">
  <circle cx="16" cy="16" r="14" fill="white" stroke="#667eea" stroke-width="2"/>
  <text x="16" y="21" text-anchor="middle" font-size="16">🕊️</text>
</svg>
`);

const START_ICON = 'data:image/svg+xml,' + encodeURIComponent(`
<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24">
  <circle cx="12" cy="12" r="10" fill="#4CAF50"/>
  <text x="12" y="16" text-anchor="middle" font-size="12" fill="white">起</text>
</svg>
`);

const END_ICON = 'data:image/svg+xml,' + encodeURIComponent(`
<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24">
  <circle cx="12" cy="12" r="10" fill="#F44336"/>
  <text x="12" y="16" text-anchor="middle" font-size="12" fill="white">终</text>
</svg>
`);

function initMap() {
    if (typeof AMap === 'undefined') {
        const mapContainer = document.getElementById('mapContainer');
        mapContainer.innerHTML = `
            <div style="display:flex;flex-direction:column;align-items:center;justify-content:center;height:100%;color:#666;text-align:center;padding:40px;">
                <div style="font-size:48px;margin-bottom:20px;">🗺️</div>
                <h3 style="margin-bottom:10px;color:#333;">高德地图未加载</h3>
                <p style="margin-bottom:15px;font-size:14px;">请在 <code style="background:#f0f0f0;padding:2px 6px;border-radius:4px;">public/index.html</code> 中配置高德地图 Key</p>
                <div style="background:#fff8e1;border:1px solid #ffe58f;border-radius:8px;padding:15px;max-width:400px;text-align:left;font-size:13px;">
                    <strong>配置步骤：</strong>
                    <ol style="margin:10px 0 0 20px;">
                        <li>访问 <a href="https://lbs.amap.com/" target="_blank">高德开放平台</a></li>
                        <li>注册账号并创建 Web端 JS API 应用</li>
                        <li>获取 Key 并替换 index.html 中的 YOUR_AMAP_KEY</li>
                    </ol>
                </div>
            </div>
        `;
        return;
    }
    map = new AMap.Map('mapContainer', {
        zoom: 11,
        center: [116.397428, 39.90923],
        mapStyle: 'amap://styles/normal',
        viewMode: '2D'
    });
}

function showToast(message, type = 'info') {
    const toast = document.getElementById('toast');
    toast.textContent = message;
    toast.className = `toast ${type}`;
    setTimeout(() => {
        toast.classList.add('hidden');
    }, 3000);
}

async function loadPigeons() {
    try {
        const response = await fetch('/api/pigeons');
        const result = await response.json();
        if (result.success) {
            renderPigeonList(result.data);
        }
    } catch (error) {
        console.error('加载鸽子列表失败:', error);
    }
}

function renderPigeonList(pigeons) {
    const listContainer = document.getElementById('pigeonList');

    if (pigeons.length === 0) {
        listContainer.innerHTML = '<div class="empty-state">暂无鸽子数据，请上传轨迹文件</div>';
        return;
    }

    listContainer.innerHTML = pigeons.map(pigeon => `
        <div class="pigeon-item ${currentPigeon && currentPigeon.id === pigeon.id ? 'active' : ''} ${pigeon.offCourse ? 'off-course' : ''}" 
             data-id="${pigeon.id}" onclick="selectPigeon('${pigeon.id}')">
            <div class="pigeon-info">
                <div class="pigeon-name">
                    ${escapeHtml(pigeon.name)}
                    ${pigeon.offCourse ? '<span class="off-course-badge">⚠️ 偏航</span>' : ''}
                </div>
                <div class="pigeon-ring">${escapeHtml(pigeon.ringNumber || '无足环号')}</div>
                ${pigeon.hasRoute ? `<div class="pigeon-distance">最大偏离: ${formatDistance(pigeon.maxDeviation || 0)}</div>` : ''}
            </div>
            <div class="pigeon-actions">
                <button class="btn btn-danger" onclick="event.stopPropagation(); deletePigeon('${pigeon.id}')">删除</button>
            </div>
        </div>
    `).join('');
}

async function selectPigeon(id) {
    stopAnimation();
    clearMap();

    try {
        const response = await fetch(`/api/pigeons/${id}`);
        const result = await response.json();

        if (result.success) {
            currentPigeon = result.data.pigeon;
            currentTrack = result.data.track;
            currentRoute = result.data.route;

            document.querySelectorAll('.pigeon-item').forEach(item => {
                item.classList.toggle('active', item.dataset.id === id);
            });

            const pigeonNameEl = document.querySelector('#currentPigeon span');
            const offCourseBadge = result.data.offCourse ? '<span class="off-course-badge">⚠️ 偏航</span>' : '';
            pigeonNameEl.innerHTML = `<span class="label">当前:</span>${currentPigeon.name} (${currentPigeon.ringNumber || '无环号'}) ${offCourseBadge}`;

            showTrackOnMap();
            showStats(result.data.stats, result.data.deviation, result.data.offCourse);

            document.getElementById('playBtn').disabled = currentTrack.length < 2;
            document.getElementById('resetBtn').disabled = currentTrack.length < 2;
            document.getElementById('speedSelect').disabled = currentTrack.length < 2;
        }
    } catch (error) {
        console.error('加载鸽子数据失败:', error);
        showToast('加载失败', 'error');
    }
}

function showTrackOnMap() {
    if (currentTrack.length === 0 || !map || typeof AMap === 'undefined') return;

    const path = currentTrack.map(p => [p.lng, p.lat]);

    trackLine = new AMap.Polyline({
        path: path,
        strokeColor: '#667eea',
        strokeWeight: 4,
        strokeOpacity: 0.8,
        lineJoin: 'round',
        showDir: true
    });
    map.add(trackLine);

    if (currentRoute && currentRoute.length >= 2) {
        const routePath = currentRoute.map(p => [p.lng, p.lat]);
        routeLine = new AMap.Polyline({
            path: routePath,
            strokeColor: '#ff9800',
            strokeWeight: 3,
            strokeOpacity: 0.5,
            strokeStyle: 'dashed',
            lineJoin: 'round'
        });
        map.add(routeLine);
    }

    startMarker = new AMap.Marker({
        position: [currentTrack[0].lng, currentTrack[0].lat],
        content: `<img src="${START_ICON}" style="width:24px;height:24px;"/>`,
        offset: new AMap.Pixel(-12, -12),
        title: '起点: ' + formatTime(currentTrack[0].timestamp)
    });
    map.add(startMarker);

    if (currentTrack.length > 1) {
        endMarker = new AMap.Marker({
            position: [currentTrack[currentTrack.length - 1].lng, currentTrack[currentTrack.length - 1].lat],
            content: `<img src="${END_ICON}" style="width:24px;height:24px;"/>`,
            offset: new AMap.Pixel(-12, -12),
            title: '终点: ' + formatTime(currentTrack[currentTrack.length - 1].timestamp)
        });
        map.add(endMarker);
    }

    pigeonMarker = new AMap.Marker({
        position: [currentTrack[0].lng, currentTrack[0].lat],
        content: `<img src="${PIGEON_ICON}" style="width:32px;height:32px;"/>`,
        offset: new AMap.Pixel(-16, -16),
        zIndex: 100
    });
    map.add(pigeonMarker);

    const allMarkers = [trackLine, startMarker, pigeonMarker];
    if (routeLine) allMarkers.push(routeLine);
    if (endMarker) allMarkers.push(endMarker);
    map.setFitView(allMarkers);
}

function showStats(stats, deviation, offCourse) {
    const statsSection = document.getElementById('statsSection');
    const statsContent = document.getElementById('statsContent');

    statsSection.classList.remove('hidden');

    let deviationHtml = '';
    if (deviation) {
        const color = offCourse ? '#ff9800' : '#4CAF50';
        deviationHtml = `
            <div class="stats-item" style="border-top:1px solid #e0e0e0;padding-top:10px;margin-top:5px;">
                <span class="stats-label" style="color:${color};font-weight:600;">
                    ${offCourse ? '⚠️ 偏航警报' : '✓ 未偏航'}
                </span>
            </div>
            <div class="stats-item">
                <span class="stats-label">最大偏离</span>
                <span class="stats-value" style="color:${color};">${formatDistance(deviation.maxDeviation)}</span>
            </div>
            <div class="stats-item">
                <span class="stats-label">平均偏离</span>
                <span class="stats-value">${formatDistance(deviation.avgDeviation)}</span>
            </div>
            <div class="stats-item">
                <span class="stats-label">偏航阈值</span>
                <span class="stats-value">500 米</span>
            </div>
        `;
    }

    statsContent.innerHTML = `
        <div class="stats-item">
            <span class="stats-label">总飞行距离</span>
            <span class="stats-value">${formatDistance(stats.distance)}</span>
        </div>
        <div class="stats-item">
            <span class="stats-label">飞行时长</span>
            <span class="stats-value">${formatDuration(stats.duration)}</span>
        </div>
        <div class="stats-item">
            <span class="stats-label">平均速度</span>
            <span class="stats-value">${formatSpeed(stats.avgSpeed)}</span>
        </div>
        <div class="stats-item">
            <span class="stats-label">最高速度</span>
            <span class="stats-value">${formatSpeed(stats.maxSpeed)}</span>
        </div>
        <div class="stats-item">
            <span class="stats-label">数据点数</span>
            <span class="stats-value">${stats.pointCount || currentTrack.length}</span>
        </div>
        ${deviationHtml}
    `;
}

function playAnimation() {
    if (currentTrack.length < 2 || isPlaying) return;

    isPlaying = true;
    document.getElementById('playBtn').disabled = true;
    document.getElementById('pauseBtn').disabled = false;

    const speed = parseFloat(document.getElementById('speedSelect').value);

    function animateStep() {
        if (!isPlaying) return;

        if (currentIndex >= currentTrack.length - 1) {
            stopAnimation();
            return;
        }

        currentIndex++;
        const point = currentTrack[currentIndex];
        pigeonMarker.setPosition([point.lng, point.lat]);

        let delay = 50;
        if (currentIndex < currentTrack.length - 1) {
            const nextPoint = currentTrack[currentIndex + 1];
            const timeDiff = (nextPoint.timestamp - point.timestamp) / 1000;
            delay = Math.max(30, Math.min(2000, timeDiff * 1000 / speed));
        }

        animationTimer = setTimeout(animateStep, delay);
    }

    animateStep();
}

function pauseAnimation() {
    isPlaying = false;
    if (animationTimer) {
        clearTimeout(animationTimer);
        animationTimer = null;
    }
    document.getElementById('playBtn').disabled = false;
    document.getElementById('pauseBtn').disabled = true;
}

function stopAnimation() {
    isPlaying = false;
    if (animationTimer) {
        clearTimeout(animationTimer);
        animationTimer = null;
    }
    currentIndex = 0;
    document.getElementById('playBtn').disabled = false;
    document.getElementById('pauseBtn').disabled = true;
}

function resetAnimation() {
    stopAnimation();
    if (pigeonMarker && currentTrack.length > 0) {
        pigeonMarker.setPosition([currentTrack[0].lng, currentTrack[0].lat]);
    }
}

function clearMap() {
    if (!map) return;
    if (trackLine) {
        map.remove(trackLine);
        trackLine = null;
    }
    if (routeLine) {
        map.remove(routeLine);
        routeLine = null;
    }
    if (pigeonMarker) {
        map.remove(pigeonMarker);
        pigeonMarker = null;
    }
    if (startMarker) {
        map.remove(startMarker);
        startMarker = null;
    }
    if (endMarker) {
        map.remove(endMarker);
        endMarker = null;
    }
    if (deviationMarker) {
        map.remove(deviationMarker);
        deviationMarker = null;
    }
}

async function uploadTrack(event) {
    event.preventDefault();

    const formData = new FormData();
    formData.append('pigeonName', document.getElementById('pigeonName').value);
    formData.append('ringNumber', document.getElementById('ringNumber').value);
    formData.append('ownerName', document.getElementById('ownerName').value);
    formData.append('trackFile', document.getElementById('trackFile').files[0]);

    const routeFileInput = document.getElementById('routeFile');
    if (routeFileInput.files && routeFileInput.files.length > 0) {
        formData.append('routeFile', routeFileInput.files[0]);
    }

    try {
        const response = await fetch('/api/upload', {
            method: 'POST',
            body: formData
        });
        const result = await response.json();

        if (result.success) {
            let msg = `上传成功！鸽子 "${result.data.pigeon.name}" 已添加`;
            if (result.data.offCourse) {
                msg += ' — ⚠️ 检测到偏航！';
            }
            showToast(msg, result.data.offCourse ? 'error' : 'success');
            document.getElementById('uploadForm').reset();
            loadPigeons();
            selectPigeon(result.data.pigeon.id);
        } else {
            showToast(result.message || '上传失败', 'error');
        }
    } catch (error) {
        showToast('上传失败: ' + error.message, 'error');
    }
}

async function deletePigeon(id) {
    if (!confirm('确定要删除这只鸽子的轨迹数据吗？')) return;

    try {
        const response = await fetch(`/api/pigeons/${id}`, {
            method: 'DELETE'
        });
        const result = await response.json();

        if (result.success) {
            showToast('删除成功', 'success');
            if (currentPigeon && currentPigeon.id === id) {
                clearMap();
                currentPigeon = null;
                currentTrack = [];
                currentRoute = null;
                document.querySelector('#currentPigeon span').textContent = '请选择一只鸽子查看轨迹';
                document.getElementById('statsSection').classList.add('hidden');
                document.getElementById('playBtn').disabled = true;
                document.getElementById('pauseBtn').disabled = true;
                document.getElementById('resetBtn').disabled = true;
                document.getElementById('speedSelect').disabled = true;
            }
            loadPigeons();
        } else {
            showToast(result.message || '删除失败', 'error');
        }
    } catch (error) {
        showToast('删除失败', 'error');
    }
}

function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

function formatDistance(meters) {
    if (meters >= 1000) {
        return (meters / 1000).toFixed(2) + ' 公里';
    }
    return meters.toFixed(0) + ' 米';
}

function formatDuration(seconds) {
    if (seconds >= 3600) {
        const hours = Math.floor(seconds / 3600);
        const minutes = Math.floor((seconds % 3600) / 60);
        return `${hours}小时${minutes}分钟`;
    }
    if (seconds >= 60) {
        return Math.floor(seconds / 60) + ' 分钟';
    }
    return seconds.toFixed(0) + ' 秒';
}

function formatSpeed(mps) {
    return (mps * 3.6).toFixed(1) + ' 公里/时';
}

function formatTime(timestamp) {
    return new Date(timestamp).toLocaleString('zh-CN');
}

document.getElementById('uploadForm').addEventListener('submit', uploadTrack);
document.getElementById('playBtn').addEventListener('click', playAnimation);
document.getElementById('pauseBtn').addEventListener('click', pauseAnimation);
document.getElementById('resetBtn').addEventListener('click', resetAnimation);

document.addEventListener('DOMContentLoaded', () => {
    initMap();
    loadPigeons();
});