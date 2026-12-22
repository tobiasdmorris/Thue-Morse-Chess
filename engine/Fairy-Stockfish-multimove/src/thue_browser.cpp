// Browser transport for the GPL-licensed Fairy-Stockfish multimove adaptation.
// Search runs synchronously on a dedicated JavaScript worker, not the UI thread.
#include <iostream>
#include <sstream>
#include <string>
#include <functional>
#ifdef __EMSCRIPTEN__
#include <emscripten/val.h>
#endif
#include "bitboard.h"
#include "endgame.h"
#include "position.h"
#include "psqt.h"
#include "search.h"
#include "thread.h"
#include "uci.h"
#include "piece.h"
#include "variant.h"
#include "tm_tactics.h"

using namespace Stockfish;

namespace {
int analysisMillis = 0;
void initialize() {
    static bool initialized = false;
    if (initialized) return;
    char name[] = "stockfish";
    char* argv[] = {name, nullptr};
    pieceMap.init();
    variants.init();
    CommandLine::init(1, argv);
    UCI::init(Options);
    Tune::init();
    PSQT::init(variants.find(Options["UCI_Variant"])->second);
    Bitboards::init();
    Position::init();
    Bitbases::init();
    Endgames::init();
    Threads.set(1);
    Options["Use NNUE"] = std::string("false");
    Options["UCI_Variant"] = std::string("thuemorse");
    Search::clear();
    initialized = true;
}

class OutputCapture : public std::stringbuf {
    std::function<void(const std::string&)> callback;
    std::string latestReport, finalMoves;
    std::streambuf* previous;
public:
    OutputCapture(std::function<void(const std::string&)> cb) : callback(cb), previous(std::cout.rdbuf(this)) {}
    int sync() override {
        // Live searches can run for hours. Forward each PV batch once and
        // retain only the last report plus the engine's final turn.
        if (callback) {
            const std::string chunk = str();
            str("");
            if (chunk.compare(0, 11, "info depth ") == 0) {
                latestReport = chunk;
                callback(latestReport);
            } else if (chunk.compare(0, 20, "info string bestturn") == 0 ||
                       chunk.compare(0, 9, "bestmove ") == 0)
                finalMoves += chunk;
        }
        return 0;
    }
    ~OutputCapture() { std::cout.rdbuf(previous); }
    std::string text() const { return latestReport + finalMoves + str(); }
};
}

static std::string runSearchImpl(const std::string& fen, const std::string& history,
                      int nodes, int depth, int skill, bool perft, int multiPV, bool extended = false, std::function<void(const std::string&)> callback = {}) {
    initialize();
    if (nodes < (extended ? 0 : 1) || nodes > (extended ? 33554432 : 1048576) || depth < (extended ? 0 : 1) || depth > (extended ? 40 : 20) || skill < -20 || skill > 20 || multiPV < 1 || multiPV > (extended ? 20 : 10))
        return "error Invalid search profile";
    Options["Skill Level"] = std::to_string(skill);
    Options["MultiPV"] = std::to_string(multiPV);
    Search::clear();
    Position pos;
    StateListPtr states(new std::deque<StateInfo>(1));
    const Variant* variant = variants.find("thuemorse")->second;
    pos.set(variant, fen.empty() ? variant->startFen : fen, false, &states->back(), Threads.main());
    std::istringstream input(history);
    std::string token;
    while (input >> token) {
        const Move move = UCI::to_move(pos, token);
        if (move == MOVE_NONE) return "error Illegal move in replay";
        states->emplace_back();
        pos.do_move(move, states->back());
    }
    Search::LimitsType limits;
    limits.startTime = now();
    limits.movetime = extended ? analysisMillis : 0;
    limits.nodes = nodes;
    limits.depth = depth;
    limits.perft = perft ? 1 : 0;
    OutputCapture capture(callback);
    Threads.start_thinking(pos, states, limits);
    return capture.text();
}

// Check the complete proposed turn. A forced reply is counted by distinct
// resulting positions, not by how many move orders reach the same position.
std::string protectTurn(const std::string& history, const std::string& proposed, int flags) {
    initialize();
    if (!flags) return proposed;
    Position p;
    std::deque<StateInfo> states(1);
    const Variant* variant = variants.find("thuemorse")->second;
    p.set(variant, variant->startFen, false, &states.back(), Threads.main());
    auto push = [&](std::string text) {
        Move m = UCI::to_move(p, text);
        if (m != MOVE_NONE) {
            states.emplace_back();
            p.do_move(m, states.back());
        }
        return m;
    };
    std::istringstream input(history);
    std::string token;
    while (input >> token)
        if (push(token) == MOVE_NONE) return proposed;
    if (p.tm_pass() || p.tm_second() || p.tm_draw()) return proposed;
    auto encode = [&](tactics::Turn turn) {
        std::string plan = UCI::move(p, turn.first);
        if (turn.second != MOVE_NONE) {
            StateInfo first, pass;
            p.do_move(turn.first, first, false, false);
            Square sq = lsb(p.pieces(p.side_to_move()));
            Move skip = make<SPECIAL>(sq,sq);
            p.do_move(skip, pass, false, false);
            plan += " " + UCI::move(p, turn.second);
            p.undo_move(skip);
            p.undo_move(turn.first);
        }
        return plan;
    };
    std::istringstream plan(proposed);
    std::vector<Move> played;
    while (plan >> token) {
        Move m = push(token);
        if (m == MOVE_NONE) return proposed;
        played.push_back(m);
        if (p.tm_pass()) {
            Move skip = push("pass");
            if (skip == MOVE_NONE) return proposed;
            played.push_back(skip);
        }
    }
    if (played.empty() || p.tm_second()) return proposed;
    if (tactics::won(p)) {
        if (!(flags & 8)) return proposed;
        for (auto m = played.rbegin(); m != played.rend(); ++m) p.undo_move(*m);
        // Skip a mate only if a non-terminal alternative avoids an immediate loss.
        // On double turns prefer to keep the engine's first submove.
        tactics::Turn alternative;
        auto consider = [&](tactics::Turn candidate) {
            tactics::Turn reply;
            if (p.tm_draw() || !p.tm_has_legal_move() || tactics::mate(p, reply)) return false;
            alternative = candidate;
            return true;
        };
        if (played.size() > 1 && tactics::each(p, [&](tactics::Turn t) {
                return t.first == played.front() && consider(t);
            })) return encode(alternative);
        return tactics::each(p, consider) ? encode(alternative) : proposed;
    }
    tactics::Turn win;
    const bool unsafe = (flags & 6) && tactics::mate(p, win);
    if (!unsafe && !(flags & 1)) return proposed;
    for (auto m = played.rbegin(); m != played.rend(); ++m) p.undo_move(*m);
    if (tactics::mate(p, win)) return (flags & 1) ? encode(win) : proposed;
    if (!unsafe) return proposed;
    auto choices = tactics::classify(p, true);
    if (choices.safe && (flags & (choices.safe == 1 ? 4 : 2)))
        return encode(choices.defence);
    return proposed;
}

std::string runSearch(const std::string& fen, const std::string& history,
                      int nodes, int depth, int skill, bool perft) {
    return runSearchImpl(fen, history, nodes, depth, skill, perft, 1);
}

std::string runAnalysis(const std::string& fen, const std::string& history,
                        int nodes, int depth, int multiPV) {
    return runSearchImpl(fen, history, nodes, depth, 20, false, multiPV);
}

#ifdef __EMSCRIPTEN__
#include <emscripten/bind.h>
std::string runLiveAnalysis(const std::string& fen, const std::string& history, int nodes, int depth, int multiPV, emscripten::val callback) {
    return runSearchImpl(fen, history, nodes, depth, 20, false, multiPV, true,
        [callback](const std::string& report) { callback(report); });
}
bool configureAnalysis(int threads, int hash, int millis) {
    if (threads < 1 || threads > 8 || hash < 16 || hash > 128 || millis < 0 || millis > 300000)
        return false;
#ifndef __EMSCRIPTEN_PTHREADS__
    if (threads != 1) return false;
#endif
    initialize();
    if (int(Options["Threads"]) != threads) Options["Threads"] = std::to_string(threads);
    if (int(Options["Hash"]) != hash) Options["Hash"] = std::to_string(hash);
    analysisMillis = millis;
    return true;
}
EMSCRIPTEN_BINDINGS(thue_browser) {
    emscripten::function("protectTurn", &protectTurn);
    emscripten::function("configureAnalysis", &configureAnalysis);
    emscripten::function("runLiveAnalysis", &runLiveAnalysis);
    emscripten::function("runSearch", &runSearch);
    emscripten::function("runAnalysis", &runAnalysis);
}
#else
// Native harness exercises the same synchronous transport before a WASM build.
int main() {
    std::string line;
    while (std::getline(std::cin, line)) {
        if (line.rfind("protect ", 0) == 0) {
            std::istringstream request(line.substr(8));
            std::string flags, history, plan;
            std::getline(request, flags, '\t');
            std::getline(request, history, '\t');
            std::getline(request, plan);
            initialize();
            std::cout << "plan " << protectTurn(history, plan, std::stoi(flags)) << "\nEND_REQUEST\n" << std::flush;
            continue;
        }
        std::istringstream request(line);
        std::string fen, history;
        int nodes, depth, skill, perft, multiPV = 1;
        std::string header;
        std::getline(request, header, '\t');
        std::istringstream settings(header);
        if (!(settings >> nodes >> depth >> skill >> perft)) return 2;
        settings >> multiPV;
        std::getline(request, fen, '\t');
        std::getline(request, history);
        std::cout << runSearchImpl(fen, history, nodes, depth, skill, perft, multiPV) << "\nEND_REQUEST\n" << std::flush;
    }
    Threads.set(0);
}
#endif
