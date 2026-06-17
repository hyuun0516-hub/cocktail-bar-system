require('dotenv').config(); 

const express = require('express');
const cors = require('cors');
const path = require('path');
const mongoose = require('mongoose');

const app = express();
const PORT = process.env.PORT || 8080;

app.use(cors()); 
app.use(express.json());
app.use(express.static(__dirname));
const MONGO_URI = process.env.MONGO_URI;

if (!MONGO_URI) {
    console.error('❌ 에러: MONGO_URI 환경 변수가 설정되지 않았습니다. .env 파일을 확인하거나 배포 플랫폼의 Environment Variables를 확인하세요.');
    process.exit(1);
}

mongoose.connect(MONGO_URI)
    .then(() => console.log('🍃 MongoDB Atlas 연결 성공! 데이터 영구 보관 시작.'))
    .catch(err => console.error('❌ MongoDB 연결 실패:', err));

const StoreSchema = new mongoose.Schema({
    storeName: { type: String, required: true, unique: true },
    password: { type: String, required: true },
    menus: { type: Array, default: [] },
    stocks: { type: Object, default: {} },
    bests: { type: Array, default: Array(10).fill("") }
});

const Store = mongoose.model('Store', StoreSchema);

app.post('/api/login', async (req, res) => {
    const { storeName, password } = req.body;
    
    if (!storeName || !password) {
        return res.status(400).json({ success: false, message: '매장명과 비밀번호를 모두 입력해주세요.' });
    }

    try {
        let store = await Store.findOne({ storeName });

        if (store) {
            if (store.password !== password) {
                return res.status(401).json({ success: false, message: '비밀번호가 일치하지 않습니다.' });
            }
        } else {
            store = new Store({
                storeName,
                password,
                menus: [],
                stocks: {},
                bests: Array(10).fill("")
            });
            await store.save();
        }
        
        res.json({ success: true, storeData: store });
    } catch (error) {
        console.error(error);
        res.status(500).json({ success: false, message: '서버 DB 처리 오류' });
    }
});

app.post('/api/menu', async (req, res) => {
    const { storeName, menu } = req.body;

    try {
        const result = await Store.findOneAndUpdate(
            { storeName },
            { $push: { menus: menu } },
            { returnDocument: 'after' }
        );

        if (result) {
            res.json({ success: true });
        } else {
            res.status(404).json({ success: false, message: '매장을 찾을 수 없습니다.' });
        }
    } catch (error) {
        res.status(500).json({ success: false, message: '메뉴 저장 실패' });
    }
});

app.post('/api/menu/update', async (req, res) => {
    const { storeName, menuId, updatedData } = req.body;

    if (!storeName || !menuId || !updatedData) {
        return res.status(400).json({ success: false, message: '필수 데이터가 누락되었습니다.' });
    }

    try {
        const store = await Store.findOne({ storeName });
        if (!store) {
            return res.status(404).json({ success: false, message: '매장을 찾을 수 없습니다.' });
        }

        let targetMenuFound = false;
        store.menus = store.menus.map(m => {
            if (String(m.id) === String(menuId)) {
                targetMenuFound = true;
                return { ...m, ...updatedData };
            }
            return m;
        });

        if (!targetMenuFound) {
            return res.status(404).json({ success: false, message: '수정할 메뉴를 찾을 수 없습니다.' });
        }

        store.markModified('menus');
        await store.save();

        res.json({ success: true, message: '메뉴가 성공적으로 수정되었습니다.' });
    } catch (error) {
        console.error('메뉴 수정 오류:', error);
        res.status(500).json({ success: false, message: '서버 DB 수정 처리 오류' });
    }
});

app.post('/api/menu/signature', async (req, res) => {
    const { storeName, menuId, isSignature } = req.body;

    try {
        const store = await Store.findOne({ storeName });
        if (!store) return res.status(404).json({ success: false, message: '매장 없음' });

        store.menus = store.menus.map(m => {
            if (String(m.id) === String(menuId)) {
                m.isSignature = isSignature;
            }
            return m;
        });

        store.markModified('menus');
        await store.save();
        res.json({ success: true });
    } catch (error) {
        res.status(500).json({ success: false, message: '시그니처 업데이트 처리 오류' });
    }
});

app.post('/api/stock/update', async (req, res) => {
    const { storeName, stocks } = req.body;

    if (!storeName || !stocks) {
        return res.status(400).json({ success: false, message: '필수 데이터가 누락되었습니다.' });
    }

    try {
        const store = await Store.findOne({ storeName });
        if (!store) return res.status(404).json({ success: false, message: '매장을 찾을 수 없습니다.' });

        store.stocks = stocks;
        store.markModified('stocks');
        await store.save();

        res.json({ success: true, message: '부재료 데이터가 안정적으로 영구 저장되었습니다.' });
    } catch (error) {
        console.error('재고 저장 오류:', error);
        res.status(500).json({ success: false, message: '서버 DB 재고 처리 오류' });
    }
});

app.post('/api/menu/delete', async (req, res) => {
    const { storeName, menuId = req.body.menuId } = req.body;

    if (!storeName || !menuId) {
        return res.status(400).json({ success: false, message: '필수 데이터가 누락되었습니다.' });
    }

    try {
        const store = await Store.findOne({ storeName });
        if (!store) {
            return res.status(404).json({ success: false, message: '매장을 찾을 수 없습니다.' });
        }

        store.menus = store.menus.filter(m => String(m.id) !== String(menuId));
        store.bests = store.bests.map(b => String(b) === String(menuId) ? "" : b);

        store.markModified('menus');
        store.markModified('bests');
        await store.save();

        res.json({ success: true, message: '메뉴가 영구 삭제되었습니다.' });
    } catch (error) {
        console.error('메뉴 삭제 오류:', error);
        res.status(500).json({ success: false, message: '서버 DB 삭제 처리 오류' });
    }
});

app.post('/api/best/update', async (req, res) => {
    const { storeName, bests } = req.body;

    if (!storeName || !bests || !Array.isArray(bests)) {
        return res.status(400).json({ success: false, message: '올바른 데이터 형식이 아닙니다.' });
    }

    try {
        const store = await Store.findOne({ storeName });
        if (!store) {
            return res.status(404).json({ success: false, message: '매장을 찾을 수 없습니다.' });
        }
        store.bests = bests;

        store.markModified('bests');
        await store.save();

        res.json({ success: true, message: '인기 순위가 데이터베이스에 실시간 반영되었습니다.' });
    } catch (error) {
        console.error('순위 저장 오류:', error);
        res.status(500).json({ success: false, message: '서버 DB 순위 처리 오류' });
    }
});

app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'index.html'));
});

app.listen(PORT, '0.0.0.0', () => {
    console.log(`🚀 칵테일 바 서버가 성공적으로 작동 중입니다! (포트: ${PORT})`);
});