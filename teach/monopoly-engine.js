(function (root, factory) {
    const engine = factory();
    if (typeof module !== 'undefined' && module.exports) module.exports = engine;
    root.MonopolyEngine = engine;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    'use strict';

    const TILE_COUNT = 24;
    const START_BONUS = 2;
    const RENT = 2;
    const EVENT_TILES = new Set([3, 9, 15, 21]);
    const DISTRICTS = ['Thư Viện', 'Phòng Thí Nghiệm', 'Nhà Thi Đấu', 'Khu Sáng Tạo'];
    const EVENT_CARDS = [
        { type: 'gain', amount: 3, text: 'Nhặt được 3 điểm thưởng.' },
        { type: 'lose', amount: 2, text: 'Làm rơi 2 điểm.' },
        { type: 'advance', amount: 2, text: 'Đi nhanh 2 ô.' },
        { type: 'back', amount: 2, text: 'Đi lùi 2 ô.' },
        { type: 'skip', text: 'Lạc trong rừng, lượt kế tiếp phải nghỉ.' },
        { type: 'steal', amount: 2, text: 'Cướp tối đa 2 điểm từ đối thủ giàu điểm nhất.' }
    ];

    function randomInteger(random, min, max) {
        return min + Math.floor(random() * (max - min + 1));
    }

    function shuffle(items, random) {
        const result = items.slice();
        for (let i = result.length - 1; i > 0; i--) {
            const j = Math.floor(random() * (i + 1));
            [result[i], result[j]] = [result[j], result[i]];
        }
        return result;
    }

    function createBoard(random) {
        let propertyNumber = 0;
        return Array.from({ length: TILE_COUNT }, function (_, index) {
            if (index === 0) return { index, type: 'start', name: 'Xuất Phát' };
            if (index === 6) return { index, type: 'forest', name: 'Vào Rừng' };
            if (EVENT_TILES.has(index)) return { index, type: 'event', name: 'Cơ Hội' };

            const district = DISTRICTS[Math.floor(propertyNumber / 4) % DISTRICTS.length];
            propertyNumber++;
            const value = randomInteger(random, 3, 8);
            return {
                index,
                type: 'property',
                name: `${district} ${propertyNumber}`,
                district,
                price: value,
                value,
                ownerId: null
            };
        });
    }

    function createGame(options) {
        const random = options.random || Math.random;
        const names = options.playerNames.map(function (name) { return String(name).trim(); }).filter(Boolean);
        const questions = options.questions.map(function (question) {
            return { q: String(question.q || '').trim(), a: String(question.a || '').trim() };
        }).filter(function (question) { return question.q && question.a; });
        const roundLimit = Number(options.roundLimit);
        const diceMode = options.diceMode || 'virtual';

        if (names.length < 2 || names.length > 6) throw new Error('Số người chơi phải từ 2 đến 6.');
        if (questions.length === 0) throw new Error('Cần ít nhất một câu hỏi có đáp án.');
        if (!Number.isInteger(roundLimit) || roundLimit < 1 || roundLimit > 30) {
            throw new Error('Số vòng phải từ 1 đến 30.');
        }
        if (diceMode !== 'virtual' && diceMode !== 'physical') {
            throw new Error('Chế độ xúc xắc không hợp lệ.');
        }

        return {
            board: createBoard(random),
            players: names.map(function (name, index) {
                return {
                    id: `player-${index + 1}`,
                    name,
                    points: 20,
                    position: 0,
                    turnsTaken: 0,
                    skippedTurns: 0
                };
            }),
            questions,
            questionDeck: shuffle(questions, random),
            questionIndex: 0,
            eventDeck: shuffle(EVENT_CARDS, random),
            eventIndex: 0,
            currentPlayerIndex: 0,
            roundLimit,
            diceMode,
            finished: false
        };
    }

    function currentPlayer(game) {
        return game.players[game.currentPlayerIndex];
    }

    function nextQuestion(game, random) {
        if (game.questionIndex >= game.questionDeck.length) {
            game.questionDeck = shuffle(game.questions, random || Math.random);
            game.questionIndex = 0;
        }
        return game.questionDeck[game.questionIndex++];
    }

    function movePlayer(game, player, steps) {
        if (!Number.isInteger(steps)) throw new Error('Số bước phải là số nguyên.');
        const direction = steps < 0 ? -1 : 1;
        for (let i = 0; i < Math.abs(steps); i++) {
            const nextPosition = (player.position + direction + TILE_COUNT) % TILE_COUNT;
            if (direction > 0 && nextPosition === 0) player.points += START_BONUS;
            player.position = nextPosition;
        }
        return game.board[player.position];
    }

    function enterForest(game, player) {
        if (game.board[player.position].type !== 'forest') throw new Error('Người chơi không đứng ở ô Vào Rừng.');
        player.skippedTurns += 1;
    }

    function resolvePropertyAnswer(game, player, correct) {
        const property = game.board[player.position];
        if (!property || property.type !== 'property') throw new Error('Người chơi không đứng trên ô đất.');

        if (correct) {
            if (property.ownerId === null) {
                if (player.points < property.price) {
                    player.points += 1;
                    return { type: 'insufficient', amount: 1 };
                }
                return { type: 'purchase-offer', amount: property.price };
            }
            if (property.ownerId === player.id) {
                player.points += 1;
                return { type: 'own-property', amount: 1 };
            }
            return { type: 'correct', amount: 0 };
        }

        if (property.ownerId && property.ownerId !== player.id) {
            const owner = game.players.find(function (candidate) { return candidate.id === property.ownerId; });
            const amount = Math.min(RENT, player.points);
            player.points -= amount;
            owner.points += amount;
            return { type: 'rent', amount, owner };
        }
        return { type: 'incorrect', amount: 0 };
    }

    function decidePropertyPurchase(game, player, shouldBuy) {
        const property = game.board[player.position];
        if (!property || property.type !== 'property' || property.ownerId !== null) {
            throw new Error('Ô đất này không còn để mua.');
        }
        if (!shouldBuy) return { type: 'declined', amount: 0 };
        if (player.points < property.price) {
            player.points += 1;
            return { type: 'insufficient', amount: 1 };
        }
        player.points -= property.price;
        property.ownerId = player.id;
        return { type: 'purchased', amount: property.price };
    }

    function drawEvent(game) {
        if (game.eventIndex >= game.eventDeck.length) {
            game.eventDeck = shuffle(EVENT_CARDS, Math.random);
            game.eventIndex = 0;
        }
        return game.eventDeck[game.eventIndex++];
    }

    function applyEvent(game, player, event) {
        switch (event.type) {
            case 'gain':
                player.points += event.amount;
                return { type: event.type, amount: event.amount };
            case 'lose': {
                const amount = Math.min(event.amount, player.points);
                player.points -= amount;
                return { type: event.type, amount };
            }
            case 'advance':
                return { type: event.type, tile: movePlayer(game, player, event.amount) };
            case 'back':
                return { type: event.type, tile: movePlayer(game, player, -event.amount) };
            case 'skip':
                player.skippedTurns += 1;
                return { type: event.type };
            case 'steal': {
                const opponents = game.players.filter(function (candidate) { return candidate.id !== player.id; });
                const richest = opponents.sort(function (a, b) { return b.points - a.points; })[0];
                if (!richest || richest.points <= 0) return { type: event.type, amount: 0 };
                const amount = Math.min(event.amount, richest.points);
                richest.points -= amount;
                player.points += amount;
                return { type: event.type, amount, owner: richest };
            }
            default:
                throw new Error(`Loại sự kiện không hợp lệ: ${event.type}`);
        }
    }

    function finishTurn(game) {
        currentPlayer(game).turnsTaken += 1;
        const skipped = [];
        if (game.players.every(function (player) { return player.turnsTaken >= game.roundLimit; })) {
            game.finished = true;
            return { ended: true, skipped };
        }

        for (let offset = 1; offset <= game.players.length; offset++) {
            const index = (game.currentPlayerIndex + offset) % game.players.length;
            const player = game.players[index];
            if (player.turnsTaken >= game.roundLimit) continue;
            if (player.skippedTurns > 0) {
                player.skippedTurns--;
                player.turnsTaken++;
                skipped.push(player.name);
                if (game.players.every(function (candidate) { return candidate.turnsTaken >= game.roundLimit; })) {
                    game.finished = true;
                    return { ended: true, skipped };
                }
                continue;
            }
            game.currentPlayerIndex = index;
            return { ended: false, skipped };
        }

        game.finished = true;
        return { ended: true, skipped };
    }

    function finalScores(game) {
        return game.players.map(function (player) {
            const landValue = game.board.reduce(function (sum, tile) {
                return sum + (tile.type === 'property' && tile.ownerId === player.id ? tile.value : 0);
            }, 0);
            return { player, cash: player.points, landValue, total: player.points + landValue };
        }).sort(function (a, b) { return b.total - a.total; });
    }

    return {
        TILE_COUNT,
        START_BONUS,
        RENT,
        createGame,
        currentPlayer,
        nextQuestion,
        movePlayer,
        enterForest,
        resolvePropertyAnswer,
        decidePropertyPurchase,
        drawEvent,
        applyEvent,
        finishTurn,
        finalScores
    };
});
