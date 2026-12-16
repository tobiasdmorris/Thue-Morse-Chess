// Browser transport for the GPL-licensed Fairy-Stockfish multimove adaptation.
// Search runs synchronously on a dedicated JavaScript worker, not the UI thread.
#include <iostream>
#include <sstream>
#include <string>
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

class OutputCapture {
    std::ostringstream stream;
    std::streambuf* previous;
public:
    OutputCapture() : previous(std::cout.rdbuf(stream.rdbuf())) {}
    ~OutputCapture() { std::cout.rdbuf(previous); }
    std::string text() const { return stream.str(); }
};
}

std::string runSearch(const std::string& fen, const std::string& history,
                      int nodes, int depth, int skill, bool perft) {
    initialize();
    if (nodes < 1 || nodes > 1048576 || depth < 1 || depth > 20 || skill < -20 || skill > 20)
        return "error Invalid search profile";
    Options["Skill Level"] = std::to_string(skill);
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
    limits.nodes = nodes;
    limits.depth = depth;
    limits.perft = perft ? 1 : 0;
    OutputCapture capture;
    Threads.start_thinking(pos, states, limits);
    return capture.text();
}

#ifdef __EMSCRIPTEN__
#include <emscripten/bind.h>
EMSCRIPTEN_BINDINGS(thue_browser) {
    emscripten::function("runSearch", &runSearch);
}
#else
// Native harness exercises the same synchronous transport before a WASM build.
int main() {
    std::string line;
    while (std::getline(std::cin, line)) {
        std::istringstream request(line);
        std::string fen, history;
        int nodes, depth, skill, perft;
        if (!(request >> nodes >> depth >> skill >> perft)) return 2;
        request.ignore(1);
        std::getline(request, fen, '\t');
        std::getline(request, history);
        std::cout << runSearch(fen, history, nodes, depth, skill, perft) << "\nEND_REQUEST\n" << std::flush;
    }
    Threads.set(0);
}
#endif
