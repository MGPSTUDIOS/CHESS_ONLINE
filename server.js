const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static(__dirname));

let activeLobbies = {}; 
// Очередь теперь в массиве для надежности
let randomQueue = [];

io.on('connection', (socket) => {
    console.log('Подключен:', socket.id);

    // --- 1. СЛУЧАЙНЫЙ ПОИСК (ЛОГИКА ПАР) ---
    socket.on('joinRandomQueue', (nickname) => {
        socket.nickname = nickname || "Аноним";
        
        // Проверяем, нет ли нас уже в очереди
        if (!randomQueue.find(s => s.id === socket.id)) {
            randomQueue.push(socket);
            console.log(`В очереди: ${randomQueue.length} чел.`);
        }

        // Если набралась пара (четное число)
        if (randomQueue.length >= 2) {
            const p1 = randomQueue.shift();
            const p2 = randomQueue.shift();

            const roomId = 'rand_' + p1.id + p2.id;
            p1.join(roomId);
            p2.join(roomId);

            // Запускаем мгновенно
            io.to(p1.id).emit('gameInit', { role: 'w', opponent: p2.nickname, roomId: roomId });
            io.to(p2.id).emit('gameInit', { role: 'b', opponent: p1.nickname, roomId: roomId });
            
            console.log(`Пара сформирована: ${p1.nickname} vs ${p2.nickname}`);
        }
    });

    socket.on('cancelRandomQueue', () => {
        randomQueue = randomQueue.filter(s => s.id !== socket.id);
    });

    // --- 2. ЛОББИ ПО НИКУ ---
    socket.on('createLobby', (nickname) => {
        socket.nickname = nickname || "Аноним";
        activeLobbies[socket.nickname] = { hostId: socket.id, guestId: null, guestName: null };
        socket.join(socket.nickname); 
        socket.emit('lobbyCreated', socket.nickname);
    });

    socket.on('joinLobby', (data) => {
        const { hostNickname, myNickname } = data;
        socket.nickname = myNickname || "Гость";
        if (activeLobbies[hostNickname] && !activeLobbies[hostNickname].guestId) {
            activeLobbies[hostNickname].guestId = socket.id;
            activeLobbies[hostNickname].guestName = socket.nickname;
            socket.join(hostNickname);
            io.to(activeLobbies[hostNickname].hostId).emit('playerJoined', socket.nickname);
            socket.emit('joinedSuccess', hostNickname);
        } else {
            socket.emit('errorMsg', 'Лобби не найдено или заполнено');
        }
    });

    socket.on('startLobbyGame', (hostNickname) => {
        const lobby = activeLobbies[hostNickname];
        if (lobby && socket.id === lobby.hostId) {
            io.to(lobby.hostId).emit('gameInit', { role: 'w', opponent: lobby.guestName, roomId: hostNickname });
            io.to(lobby.guestId).emit('gameInit', { role: 'b', opponent: hostNickname, roomId: hostNickname });
            delete activeLobbies[hostNickname]; 
        }
    });

    socket.on('move', (data) => {
        socket.to(data.roomId).emit('move', data.move);
    });

    socket.on('disconnect', () => {
        randomQueue = randomQueue.filter(s => s.id !== socket.id);
        for (let key in activeLobbies) {
            if (activeLobbies[key].hostId === socket.id) delete activeLobbies[key];
        }
    });
});

server.listen(3000, () => console.log('Сервер v1.2: http://localhost:3000'));