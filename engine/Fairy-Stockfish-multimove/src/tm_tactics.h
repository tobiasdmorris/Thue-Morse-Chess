#pragma once
#include "movegen.h"
#include "position.h"
#include <unordered_set>

namespace Stockfish::tactics {
struct Turn {
    Move first = MOVE_NONE, second = MOVE_NONE;
};

// Visit positions at handover, with the engine's internal pass between submoves.
template<class F>
bool each(Position& p, F visit) {
    const bool two = p.tm_double();
    StateInfo first, pass, last;
    for (Move a : MoveList<NON_EVASIONS>(p)) {
        if (!p.tm_legal(a)) continue;
        p.do_move(a, first, false, false);
        bool done = false;
        if (!two) done = visit(Turn{a});
        else {
            Square sq = lsb(p.pieces(p.side_to_move()));
            Move skip = make<SPECIAL>(sq, sq);
            p.do_move(skip, pass, false, false);
            for (Move b : MoveList<NON_EVASIONS>(p)) {
                if (!p.tm_legal(b)) continue;
                p.do_move(b, last, false, false);
                done = visit(Turn{a,b});
                p.undo_move(b);
                if (done) break;
            }
            p.undo_move(skip);
        }
        p.undo_move(a);
        if (done) return true;
    }
    return false;
}

inline bool won(Position& p) {
    return p.tm_in_check() && !p.tm_has_legal_move();
}

inline bool mate(Position& p, Turn& plan) {
    return !p.tm_draw() && each(p, [&](Turn t) {
        if (!won(p)) return false;
        plan = t;
        return true;
    });
}

struct Choices {
    int safe = 0;
    bool unsafe = false;
    Turn defence;
};

inline Choices classify(Position& p, bool knownUnsafe = false) {
    Choices choices;
    choices.unsafe = knownUnsafe;
    std::unordered_set<Key> seen;
    each(p, [&](Turn t) {
        // Commuting submoves with identical rights count as one defence.
        Key key = p.state()->tmRepetitionKey ^ make_key(p.state()->rule50);
        if (!seen.insert(key).second) return false;
        Turn win;
        if (mate(p, win)) choices.unsafe = true;
        else if (choices.safe < 2) {
            choices.defence = t;
            ++choices.safe;
        }
        return choices.safe == 2 && choices.unsafe;
    });
    return choices;
}
} // namespace Stockfish::tactics
