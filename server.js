const express = require('express');
const multer = require('multer');
const cors = require('cors');
const path = require('path');
const fs = require('fs');

const db = require('./db');
const { parseTrackFile, parseRouteFile, getTrackStats, calculateDeviation, isOffCourse, OFF_COURSE_THRESHOLD } = require('./trackParser');

const app = express();
const PORT = process.env.PORT || 3000;

const UPLOAD_DIR = path.join(__dirname, 'uploads');
if (!fs.existsSync(UPLOAD_DIR)) {
    fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}

const storage = multer.diskStorage({
    destination: (req, file, cb) => {
        cb(null, UPLOAD_DIR);
    },
    filename: (req, file, cb) => {
        const uniqueName = Date.now() + '-' + file.originalname;
        cb(null, uniqueName);
    }
});

const upload = multer({
    storage,
    fileFilter: (req, file, cb) => {
        if (file.mimetype === 'text/plain' ||
            file.originalname.endsWith('.txt') ||
            file.originalname.endsWith('.csv') ||
            file.originalname.endsWith('.json')) {
            cb(null, true);
        } else {
            cb(new Error('只支持 .txt, .csv, .json 格式的轨迹文件'));
        }
    },
    limits: { fileSize: 10 * 1024 * 1024 }
});

db.init();

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

app.get('/api/pigeons', (req, res) => {
    const pigeons = db.getPigeons();
    const pigeonsWithStatus = pigeons.map(pigeon => {
        if (!pigeon.hasRoute) {
            return { ...pigeon, offCourse: false, maxDeviation: 0 };
        }
        const track = db.getTrack(pigeon.id);
        const route = db.getRoute(pigeon.id);
        const deviation = calculateDeviation(track, route);
        return {
            ...pigeon,
            offCourse: isOffCourse(deviation.maxDeviation),
            maxDeviation: deviation.maxDeviation
        };
    });
    res.json({ success: true, data: pigeonsWithStatus });
});

app.get('/api/pigeons/:id', (req, res) => {
    const pigeon = db.getPigeonById(req.params.id);
    if (!pigeon) {
        return res.json({ success: false, message: '未找到该鸽子' });
    }
    const track = db.getTrack(req.params.id);
    const route = db.getRoute(req.params.id);
    const stats = getTrackStats(track);
    let deviation = null;
    let offCourse = false;
    if (route) {
        deviation = calculateDeviation(track, route);
        offCourse = isOffCourse(deviation.maxDeviation);
    }
    res.json({
        success: true,
        data: {
            pigeon,
            track,
            route,
            stats,
            deviation,
            offCourse,
            threshold: OFF_COURSE_THRESHOLD
        }
    });
});

app.get('/api/pigeons/:id/track', (req, res) => {
    const track = db.getTrack(req.params.id);
    const stats = getTrackStats(track);
    res.json({ success: true, data: { track, stats } });
});

app.post('/api/upload', upload.fields([
    { name: 'trackFile', maxCount: 1 },
    { name: 'routeFile', maxCount: 1 }
]), (req, res) => {
    if (!req.files || !req.files.trackFile) {
        return res.status(400).json({ success: false, message: '请上传轨迹文件' });
    }

    try {
        const pigeonName = req.body.pigeonName || '未命名鸽子';
        const ringNumber = req.body.ringNumber || '';
        const ownerName = req.body.ownerName || '';

        const trackFile = req.files.trackFile[0];
        const trackPoints = parseTrackFile(trackFile.path);

        if (trackPoints.length === 0) {
            fs.unlinkSync(trackFile.path);
            return res.status(400).json({ success: false, message: '轨迹文件为空或格式无效' });
        }

        let routePoints = null;
        if (req.files && req.files.routeFile) {
            const routeFile = req.files.routeFile[0];
            routePoints = parseRouteFile(routeFile.path);
            if (routePoints.length < 2) {
                routePoints = null;
            }
            fs.unlinkSync(routeFile.path);
        }

        const pigeon = db.addPigeon({
            name: pigeonName,
            ringNumber,
            ownerName,
            fileName: trackFile.originalname,
            hasRoute: routePoints !== null
        });

        db.saveTrack(pigeon.id, trackPoints);

        if (routePoints) {
            db.saveRoute(pigeon.id, routePoints);
        }

        fs.unlinkSync(trackFile.path);

        const stats = getTrackStats(trackPoints);
        let deviation = null;
        let offCourse = false;

        if (routePoints) {
            deviation = calculateDeviation(trackPoints, routePoints);
            offCourse = isOffCourse(deviation.maxDeviation);
        }

        res.json({
            success: true,
            data: {
                pigeon,
                stats,
                deviation,
                offCourse,
                threshold: OFF_COURSE_THRESHOLD
            }
        });
    } catch (error) {
        if (req.files) {
            if (req.files.trackFile) {
                const trackFile = req.files.trackFile[0];
                if (fs.existsSync(trackFile.path)) fs.unlinkSync(trackFile.path);
            }
            if (req.files.routeFile) {
                const routeFile = req.files.routeFile[0];
                if (fs.existsSync(routeFile.path)) fs.unlinkSync(routeFile.path);
            }
        }
        console.error('上传失败:', error);
        res.status(500).json({ success: false, message: '上传失败: ' + error.message });
    }
});

app.delete('/api/pigeons/:id', (req, res) => {
    const result = db.deletePigeon(req.params.id);
    if (result) {
        res.json({ success: true, message: '删除成功' });
    } else {
        res.json({ success: false, message: '未找到该鸽子' });
    }
});

app.get('/api/stats', (req, res) => {
    const pigeons = db.getPigeons();
    const stats = pigeons.map(p => {
        const track = db.getTrack(p.id);
        const trackStats = getTrackStats(track);
        return { ...p, stats: trackStats };
    });
    res.json({ success: true, data: stats });
});

app.listen(PORT, () => {
    console.log(`\n========================================`);
    console.log(`  信鸽飞行轨迹追踪系统已启动`);
    console.log(`  访问地址: http://localhost:${PORT}`);
    console.log(`========================================\n`);
});