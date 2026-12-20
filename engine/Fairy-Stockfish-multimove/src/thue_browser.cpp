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
