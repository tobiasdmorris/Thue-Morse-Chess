// GPL-3.0-or-later. Browser transport for the unchanged full-turn engine.
#include "thue_morse.cpp"
namespace Stockfish::ThueMorse {
std::string chooseWeb(const std::string& line) {
    static const bool initialized = [] {
        pieceMap.init(); variants.init(); PSQT::init(variants.find("chess")->second); Bitboards::init(); return true;
    }();
    (void)initialized;
    std::istringstream in(line); State s;
    uint64_t nodes, seed; int depth; double noise, blunder;
    if (!readState(in,s) || !(in>>nodes>>depth>>noise>>blunder>>seed)) return "error bad-request";
    if (nodes<1 || nodes>1048576 || depth<1 || depth>20 || !std::isfinite(noise) || noise<0 || noise>1000 || !std::isfinite(blunder) || blunder<0 || blunder>1) return "error bad-profile";
    auto plan=chooseTurn(s,nodes,depth,noise,blunder,seed);
    std::string result="turn"; for(auto m:plan) result+=' '+uci(m); return result;
}
}
#ifdef __EMSCRIPTEN__
#include <emscripten/bind.h>
EMSCRIPTEN_BINDINGS(thue_morse_web) { emscripten::function("chooseTurn", &Stockfish::ThueMorse::chooseWeb); }
#else
int main(){ std::string line; while(std::getline(std::cin,line)) std::cout<<Stockfish::ThueMorse::chooseWeb(line)<<'\n'<<std::flush; }
#endif
