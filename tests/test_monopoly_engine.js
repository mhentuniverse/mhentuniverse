const assert = require('node:assert/strict');
const Monopoly = require('../teach/monopoly-engine.js');

function makeGame(playerNames = ['A', 'B'], roundLimit = 3) {
    return Monopoly.createGame({
        playerNames,
        roundLimit,
        questions: [{ q: 'Q1', a: 'A1' }, { q: 'Q2', a: 'A2' }],
        random: () => 0
    });
}

function testBoardAndStartingFunds() {
    const game = makeGame();
    assert.equal(game.board.length, 24);
    assert.equal(game.board[0].type, 'start');
    assert.equal(game.board[6].type, 'forest');
    assert.ok(game.board.filter(tile => tile.type === 'property').every(tile => tile.price >= 3 && tile.price <= 8));
    assert.deepEqual(game.players.map(player => player.points), [20, 20]);
}

function testPropertyPurchaseAndRent() {
    const game = makeGame();
    const first = game.players[0];
    const second = game.players[1];
    const property = game.board.find(tile => tile.type === 'property');
    first.position = property.index;

    const offer = Monopoly.resolvePropertyAnswer(game, first, true);
    assert.equal(offer.type, 'purchase-offer');
    assert.equal(property.ownerId, null);
    const purchase = Monopoly.decidePropertyPurchase(game, first, true);
    assert.equal(purchase.type, 'purchased');
    assert.equal(property.ownerId, first.id);
    assert.equal(first.points, 20 - property.price);

    second.position = property.index;
    const rent = Monopoly.resolvePropertyAnswer(game, second, false);
    assert.equal(rent.type, 'rent');
    assert.equal(rent.amount, Monopoly.RENT);
    assert.equal(second.points, 18);
    assert.equal(first.points, 20 - property.price + 2);
}

function testDecliningPurchase() {
    const game = makeGame();
    const player = game.players[0];
    const property = game.board.find(tile => tile.type === 'property');
    player.position = property.index;

    assert.equal(Monopoly.resolvePropertyAnswer(game, player, true).type, 'purchase-offer');
    assert.equal(Monopoly.decidePropertyPurchase(game, player, false).type, 'declined');
    assert.equal(property.ownerId, null);
    assert.equal(player.points, 20);
}

function testPassingStartAndForestSkip() {
    const game = makeGame();
    const player = game.players[0];
    player.position = 23;
    Monopoly.movePlayer(game, player, 2);
    assert.equal(player.position, 1);
    assert.equal(player.points, 22);

    player.position = 5;
    assert.equal(Monopoly.movePlayer(game, player, 1).type, 'forest');
    Monopoly.enterForest(game, player);
    game.currentPlayerIndex = 0;
    const firstTurn = Monopoly.finishTurn(game);
    assert.deepEqual(firstTurn.skipped, []);
    assert.equal(game.currentPlayerIndex, 1);
    const secondTurn = Monopoly.finishTurn(game);
    assert.deepEqual(secondTurn.skipped, ['A']);
    assert.equal(game.currentPlayerIndex, 1);
    assert.equal(player.skippedTurns, 0);
    assert.equal(player.turnsTaken, 2);
    assert.equal(game.players[1].turnsTaken, 1);
}

function testEventAndFinalScore() {
    const game = makeGame();
    const player = game.players[0];
    const property = game.board.find(tile => tile.type === 'property');
    player.position = property.index;
    Monopoly.resolvePropertyAnswer(game, player, true);
    Monopoly.decidePropertyPurchase(game, player, true);

    const event = Monopoly.applyEvent(game, player, { type: 'gain', amount: 3 });
    assert.equal(event.amount, 3);
    assert.equal(player.points, 20 - property.value + 3);
    assert.equal(Monopoly.finalScores(game)[0].total, 23);
}

function testInsufficientFundsAndEventFloor() {
    const game = makeGame();
    const player = game.players[0];
    const property = game.board.find(tile => tile.type === 'property');
    player.position = property.index;
    player.points = 1;

    const purchase = Monopoly.resolvePropertyAnswer(game, player, true);
    assert.equal(purchase.type, 'insufficient');
    assert.equal(property.ownerId, null);
    assert.equal(player.points, 2);

    Monopoly.applyEvent(game, player, { type: 'lose', amount: 5 });
    assert.equal(player.points, 0);
}

function testFixedTurnLimit() {
    const game = makeGame(['A', 'B'], 1);
    assert.equal(Monopoly.finishTurn(game).ended, false);
    assert.equal(Monopoly.finishTurn(game).ended, true);
    assert.equal(game.finished, true);
}

function testDiceMode() {
    const game = Monopoly.createGame({
        playerNames: ['A', 'B'],
        roundLimit: 2,
        diceMode: 'physical',
        questions: [{ q: 'Q', a: 'A' }]
    });
    assert.equal(game.diceMode, 'physical');
    assert.throws(() => Monopoly.createGame({
        playerNames: ['A', 'B'],
        roundLimit: 2,
        diceMode: 'loaded',
        questions: [{ q: 'Q', a: 'A' }]
    }), /Chế độ xúc xắc không hợp lệ/);
}

function testInvalidSetup() {
    assert.throws(() => Monopoly.createGame({
        playerNames: ['Only one'],
        roundLimit: 2,
        questions: [{ q: 'Q', a: 'A' }]
    }), /2 đến 6/);
    assert.throws(() => Monopoly.createGame({
        playerNames: ['A', 'B'],
        roundLimit: 2,
        questions: []
    }), /ít nhất một câu hỏi/);
}

testBoardAndStartingFunds();
testPropertyPurchaseAndRent();
testDecliningPurchase();
testPassingStartAndForestSkip();
testEventAndFinalScore();
testInsufficientFundsAndEventFloor();
testFixedTurnLimit();
testDiceMode();
testInvalidSetup();
console.log('Monopoly engine tests passed.');
