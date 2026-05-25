const fs = require('fs');

const BEIJING_OFFSET_MS = 8 * 3600 * 1000;

function parseTrackFile(filePath) {
    const content = fs.readFileSync(filePath, 'utf-8');
    const lines = content.trim().split('\n');
    const points = [];

    for (let i = 0; i < lines.length; i++) {
        const line = lines[i].trim();
        if (!line || line.startsWith('#') || line.startsWith('//')) {
            continue;
        }

        let parts;
        if (line.includes(',')) {
            parts = line.split(',').map(p => p.trim());
        } else {
            parts = line.split(/\s+/).map(p => p.trim());
        }

        if (parts.length < 3) {
            continue;
        }

        const lng = parseFloat(parts[0]);
        const lat = parseFloat(parts[1]);
        const timestamp = parts[2];

        if (isNaN(lng) || isNaN(lat)) {
            continue;
        }

        let ts;
        if (/^\d+$/.test(timestamp)) {
            ts = parseInt(timestamp, 10);
            if (ts < 100000000000) {
                ts *= 1000;
            }
        } else {
            ts = new Date(timestamp).getTime();
            if (isNaN(ts)) {
                ts = Date.now();
            }
        }

        ts -= BEIJING_OFFSET_MS;

        points.push({ lng, lat, timestamp: ts });
    }

    points.sort((a, b) => a.timestamp - b.timestamp);

    return points;
}

function getTrackStats(points) {
    if (points.length === 0) {
        return { distance: 0, duration: 0, avgSpeed: 0, maxSpeed: 0, startTime: null, endTime: null };
    }

    let totalDistance = 0;
    let maxSpeed = 0;

    for (let i = 1; i < points.length; i++) {
        const d = calcDistance(
            points[i - 1].lng, points[i - 1].lat,
            points[i].lng, points[i].lat
        );
        totalDistance += d;

        const dt = (points[i].timestamp - points[i - 1].timestamp) / 1000;
        if (dt > 0) {
            const speed = d / dt;
            if (speed > maxSpeed) maxSpeed = speed;
        }
    }

    const duration = (points[points.length - 1].timestamp - points[0].timestamp) / 1000;
    const avgSpeed = duration > 0 ? totalDistance / duration : 0;

    return {
        distance: totalDistance,
        duration,
        avgSpeed,
        maxSpeed,
        startTime: points[0].timestamp,
        endTime: points[points.length - 1].timestamp,
        pointCount: points.length
    };
}

function calcDistance(lng1, lat1, lng2, lat2) {
    const R = 6371000;
    const toRad = (deg) => deg * Math.PI / 180;
    const dLat = toRad(lat2 - lat1);
    const dLng = toRad(lng2 - lng1);
    const a =
        Math.sin(dLat / 2) * Math.sin(dLat / 2) +
        Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
        Math.sin(dLng / 2) * Math.sin(dLng / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return R * c;
}

function parseRouteFile(filePath) {
    const content = fs.readFileSync(filePath, 'utf-8');
    const lines = content.trim().split('\n');
    const points = [];

    for (let i = 0; i < lines.length; i++) {
        const line = lines[i].trim();
        if (!line || line.startsWith('#') || line.startsWith('//')) {
            continue;
        }

        let parts;
        if (line.includes(',')) {
            parts = line.split(',').map(p => p.trim());
        } else {
            parts = line.split(/\s+/).map(p => p.trim());
        }

        if (parts.length < 2) continue;

        const lng = parseFloat(parts[0]);
        const lat = parseFloat(parts[1]);

        if (isNaN(lng) || isNaN(lat)) continue;

        points.push({ lng, lat });
    }

    return points;
}

function distanceToSegment(px, py, ax, ay, bx, by) {
    const dx = bx - ax;
    const dy = by - ay;
    const lengthSq = dx * dx + dy * dy;

    if (lengthSq === 0) {
        return calcDistance(px, py, ax, ay);
    }

    let t = ((px - ax) * dx + (py - ay) * dy) / lengthSq;
    t = Math.max(0, Math.min(1, t));

    const closestLng = ax + t * dx;
    const closestLat = ay + t * dy;

    return calcDistance(px, py, closestLng, closestLat);
}

function calculateDeviation(trackPoints, routePoints) {
    if (!routePoints || routePoints.length < 2) {
        return { maxDeviation: 0, avgDeviation: 0, maxDeviationPoint: null };
    }

    let maxDev = 0;
    let totalDev = 0;
    let maxDevPoint = null;

    for (const tp of trackPoints) {
        let minDist = Infinity;

        for (let i = 0; i < routePoints.length - 1; i++) {
            const dist = distanceToSegment(
                tp.lng, tp.lat,
                routePoints[i].lng, routePoints[i].lat,
                routePoints[i + 1].lng, routePoints[i + 1].lat
            );
            if (dist < minDist) {
                minDist = dist;
            }
        }

        if (minDist === Infinity) minDist = 0;
        if (minDist > maxDev) {
            maxDev = minDist;
            maxDevPoint = tp;
        }
        totalDev += minDist;
    }

    return {
        maxDeviation: maxDev,
        avgDeviation: trackPoints.length > 0 ? totalDev / trackPoints.length : 0,
        maxDeviationPoint: maxDevPoint
    };
}

function getMaxDeviation(trackPoints, routePoints) {
    return calculateDeviation(trackPoints, routePoints).maxDeviation;
}

const OFF_COURSE_THRESHOLD = 500;

function isOffCourse(maxDeviation, threshold = OFF_COURSE_THRESHOLD) {
    return maxDeviation > threshold;
}

module.exports = {
    parseTrackFile, parseRouteFile, getTrackStats,
    calcDistance, calculateDeviation, getMaxDeviation,
    isOffCourse, OFF_COURSE_THRESHOLD
};