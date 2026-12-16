/* Thue–Morse chess experimental mode for Fairy-Stockfish.
   Uses Fairy-Stockfish bitboards, magic attacks and classical PSQT.
   Distributed under GNU GPL v3 or later; see Copying.txt. */
#include "thue_morse.h"
#include "bitboard.h"
#include "piece.h"
#include "psqt.h"
#include "variant.h"
#include <algorithm>
#include <array>
#include <cctype>
#include <cmath>
#include <cstdint>
#include <iostream>
#include <optional>
#include <random>
#include <sstream>
#include <string>
#include <vector>

namespace Stockfish::ThueMorse {
namespace {
constexpr int Mate = 1000000;
constexpr int Infinity = 2000000;
int turn(uint64_t n) { int parity=0; while(n) { parity^=1; n&=n-1; } return parity?-1:1; }
int side(char p) { return p=='.'?0:(p>='A'&&p<='Z'?1:-1); }
char lower(char p) { return char(std::tolower(static_cast<unsigned char>(p))); }
int type(char p) { switch(lower(p)){case 'p':return 1;case 'n':return 2;case 'b':return 3;case 'r':return 4;case 'q':return 5;case 'k':return 6;default:return 0;} }
Color color(int c) { return c==1?WHITE:BLACK; }
PieceType sfType(int p) { constexpr PieceType types[]={NO_PIECE_TYPE,PAWN,KNIGHT,BISHOP,ROOK,QUEEN,KING};return types[p]; }
int index(int x88) { return (7-(x88>>4))*8+(x88&7); }
int x88(int s) { return (7-(s>>3))*16+(s&7); }
int epOwner(int s) { return s/8==5?1:-1; }
Bitboard bit(int s) { return Bitboard(1)<<s; }
std::string square(int s) { return {char('a'+s%8),char('1'+s/8)}; }
struct Move { int from,to; char promo=0; enum Flag { Normal, EnPassant, Castle } flag=Normal; };
std::string uci(Move m) { return square(m.from)+square(m.to)+(m.promo?std::string(1,m.promo):""); }
struct State {
    std::array<char,64> b{};
    std::array<std::array<Bitboard,7>,2> pieces{};
    std::array<Bitboard,2> occupied{};
    uint64_t n=0; int t=1,c=0,half=0;
    std::vector<int> ep;
    std::vector<std::string> history;
    State(){b.fill('.');}
    void put(int sq,char p){
        char prev=b[sq];if(prev!='.'){int col=color(side(prev));pieces[col][type(prev)]&=~bit(sq);occupied[col]&=~bit(sq);}
        b[sq]=p;if(p!='.'){int col=color(side(p));pieces[col][type(p)]|=bit(sq);occupied[col]|=bit(sq);}
    }
    Bitboard all() const {return occupied[0]|occupied[1];}
    int king(int c0) const {auto bb=pieces[color(c0)][6];return bb?int(lsb(bb)):-1;}
};
Bitboard attacks(int p,int c,int sq,Bitboard occ){const Square s=Square(sq);switch(p){
    case 1:return pawn_attacks_bb(color(c),s);
    case 2:return attacks_bb<KNIGHT>(s,occ);
    case 3:return attacks_bb<BISHOP>(s,occ);
    case 4:return attacks_bb<ROOK>(s,occ);
    case 5:return attacks_bb<QUEEN>(s,occ);
    case 6:return attacks_bb<KING>(s,occ);
    default:return 0;
}}
bool attacked(const State& s,int target,int by){
    if(target<0)return false;
    const auto& p=s.pieces[color(by)];auto occ=s.all();
    return (attacks(1,-by,target,occ)&p[1])||(attacks(2,by,target,occ)&p[2])
        ||(attacks(3,by,target,occ)&(p[3]|p[5]))||(attacks(4,by,target,occ)&(p[4]|p[5]))
        ||(attacks(6,by,target,occ)&p[6]);
}
bool checked(const State& s,int c){return attacked(s,s.king(c),-c);}
std::vector<int> epTargets(const State& s){std::vector<int> out;for(int e:s.ep){if(e<0||e>=64||(e/8!=5&&e/8!=2))continue;int c=epOwner(e);if(s.b[e-8*c]==(c==1?'p':'P'))out.push_back(e);}return out;}
std::vector<Move> epMoves(const State& s,const std::vector<int>& targets){std::vector<Move> out;for(int e:targets)if(epOwner(e)==s.t&&s.b[e]=='.'){
    Bitboard bb=attacks(1,-s.t,e,s.all())&s.pieces[color(s.t)][1];while(bb)out.push_back({int(pop_lsb(bb)),e,0,Move::EnPassant});}return out;}
State movedBoard(const State& s,Move m){State r=s;char p=s.b[m.from];r.put(m.from,'.');r.put(m.to,m.promo?(s.t==1?char(std::toupper(m.promo)):m.promo):p);
    if(m.flag==Move::EnPassant)r.put(m.to-8*s.t,'.');
    if(m.flag==Move::Castle){int rf=m.to>m.from?m.from+3:m.from-4,rt=m.to>m.from?m.from+1:m.from-1;r.put(rt,r.b[rf]);r.put(rf,'.');}return r;}
bool castleSafe(const State& s,int f,int t){if(attacked(s,f,-s.t))return false;State transit=s;int step=t>f?1:-1;transit.put(f,'.');transit.put(f+step,s.b[f]);if(attacked(transit,f+step,-s.t))return false;return !attacked(movedBoard(s,{f,t,0,Move::Castle}),t,-s.t);}
std::vector<Move> pseudo(const State& s){if(s.king(1)<0||s.king(-1)<0)return {};auto out=epMoves(s,epTargets(s));const int c=s.t;const auto occ=s.all();auto own=s.occupied[color(c)];
    while(own){int f=int(pop_lsb(own));int p=type(s.b[f]);auto add=[&](int t,Move::Flag flag=Move::Normal){if(p==1&&(t/8==0||t/8==7)){for(char q:std::string("qrbn"))out.push_back({f,t,q,flag});}else out.push_back({f,t,0,flag});};
        Bitboard bb=attacks(p,c,f,occ)&~s.occupied[color(c)];
        if(p==1){bb&=s.occupied[color(-c)];int t=f+8*c;if(t>=0&&t<64&&s.b[t]=='.'){add(t);if(f/8==(c==1?1:6)&&s.b[t+8*c]=='.')add(t+8*c);}}
        while(bb)add(int(pop_lsb(bb)));
        if(p==6&&f==(c==1?4:60)){int ks=c==1?1:4,qs=ks*2;char rook=c==1?'R':'r';
            if((s.c&ks)&&s.b[f+3]==rook&&s.b[f+1]=='.'&&s.b[f+2]=='.'&&castleSafe(s,f,f+2))add(f+2,Move::Castle);
            if((s.c&qs)&&s.b[f-4]==rook&&s.b[f-1]=='.'&&s.b[f-2]=='.'&&s.b[f-3]=='.'&&castleSafe(s,f,f-2))add(f-2,Move::Castle);
        }
    }return out;
}
bool finish(const State& s,Move m){return type(s.b[m.to])==6||!checked(movedBoard(s,m),s.t);}
int rookBit(int f){switch(f){case 7:return 1;case 0:return 2;case 63:return 4;case 56:return 8;default:return 0;}}
State advance(const State& s,Move m){State r=movedBoard(s,m);char p=s.b[m.from],captured=s.b[m.to];
    if(p=='K'||captured=='K')r.c&=~3;if(p=='k'||captured=='k')r.c&=~12;
    if(type(p)==4)r.c&=~rookBit(m.from);if(type(captured)==4)r.c&=~rookBit(m.to);
    ++r.n;r.t=turn(r.n);r.half=(type(p)==1||captured!='.'||m.flag==Move::EnPassant)?0:s.half+1;r.ep.clear();
    for(int e:epTargets(s)){int owner=epOwner(e),victim=e-8*owner;if(!(owner==s.t&&r.t!=s.t)&&m.from!=victim&&r.b[victim]==(owner==1?'p':'P'))r.ep.push_back(e);}
    if(type(p)==1&&std::abs(m.to-m.from)==16)r.ep.push_back((m.to+m.from)/2);return r;
}
bool canFinish(const State& s){for(auto m:pseudo(s))if(finish(s,m))return true;return false;}
std::string repetitionKey(const State& s){auto targets=epTargets(s);std::vector<int> active,relevant;bool dbl=turn(s.n+1)==s.t;
    auto add=[&](int t){if(std::find(relevant.begin(),relevant.end(),t)==relevant.end())relevant.push_back(t);};
    for(int t:targets)(epOwner(t)==s.t?active:relevant).push_back(t);
    if(!active.empty()){
        if(!dbl){for(auto m:epMoves(s,active))if(finish(s,m))add(m.to);}
        else for(auto m:pseudo(s)){if(type(s.b[m.to])==6)continue;auto next=advance(s,m);if(m.flag==Move::EnPassant&&canFinish(next))add(m.to);for(auto reply:epMoves(next,epTargets(next)))if(finish(next,reply))add(reply.to);if(std::all_of(active.begin(),active.end(),[&](int t){return std::find(relevant.begin(),relevant.end(),t)!=relevant.end();}))break;}
    }
    std::string key(128,'.');for(int i=0;i<64;++i)key[x88(i)]=s.b[i];key+=':'+std::to_string(s.t)+':'+std::to_string(dbl?2:1)+':'+std::to_string(s.c)+':';
    std::vector<int> converted;for(int t:relevant)converted.push_back(x88(t));std::sort(converted.begin(),converted.end());for(size_t i=0;i<converted.size();++i){if(i)key+=',';key+=std::to_string(converted[i]);}return key;
}
State apply(const State& s,Move m){auto r=advance(s,m);if(r.half==0||r.c!=s.c)r.history.clear();if(r.history.empty()&&r.half!=0&&r.c==s.c)r.history.push_back(repetitionKey(s));r.history.push_back(repetitionKey(r));return r;}
bool draw(const State& s){if(s.n&&turn(s.n-1)==s.t&&checked(s,s.t))return false;if(s.half>=100)return true;return s.history.size()>=3&&std::count(s.history.begin(),s.history.end(),s.history.back())>=3;}
std::vector<Move> legal(const State& s){std::vector<Move> out;bool dbl=turn(s.n+1)==s.t;for(auto m:pseudo(s)){if(!dbl||type(s.b[m.to])==6){if(!finish(s,m))continue;}else{auto r=apply(s,m);if(!draw(r)&&!canFinish(r))continue;}out.push_back(m);}return out;}
int outcome(const State& s,const std::vector<Move>& moves){if(s.king(1)<0)return -1;if(s.king(-1)<0)return 1;if(moves.empty()&&checked(s,s.t))return -s.t;if(draw(s)||moves.empty())return 0;return 2;}
int value(int p){constexpr int v[]={0,100,320,330,500,950,20000};return v[p];}
int evaluation(const State& s){int mg=0,eg=0,phase=0,mob=0;auto occ=s.all();constexpr int weights[]={0,0,1,1,2,4,0};constexpr int mobility[]={0,0,4,4,2,1,0};
    for(int c:{1,-1})for(int p=1;p<=6;++p){auto bb=s.pieces[color(c)][p];while(bb){int sq=int(pop_lsb(bb));Score ps=PSQT::psq[make_piece(color(c),sfType(p))][sq];mg+=mg_value(ps);eg+=eg_value(ps);phase+=weights[p];mob+=c*mobility[p]*popcount(attacks(p,c,sq,occ)&~s.occupied[color(c)]);}}
    phase=std::min(24,phase);int score=(mg*phase+eg*(24-phase))/24*100/int(PawnValueMg)+mob;
    for(int c:{1,-1}){int k=s.king(c);if(k<0)continue;auto area=attacks(6,c,k,occ);int danger=0;while(area)danger+=attacked(s,int(pop_lsb(area)),-c);score-=c*danger*(turn(s.n+1)==-c?18:10);if(checked(s,c))score-=c*(s.t==-c?8000:180);}
    return score;
}
int ordering(const State& s,Move m){int victim=value(type(s.b[m.to]));if(type(s.b[m.to])==6)return Mate;return (victim?16*victim-value(type(s.b[m.from])):0)+(m.promo?8*value(type(m.promo)):0)+(m.flag==Move::EnPassant?1500:0)+(m.flag==Move::Castle?70:0);}
struct Search {uint64_t nodes=0,budget=1;bool aborted=false;
    int visit(const State& s,int depth,int alpha,int beta,int ply,int extension,std::optional<Move>* bestMove=nullptr){
        if(nodes>=budget){aborted=true;return 0;}++nodes;auto moves=legal(s);int end=outcome(s,moves);if(end!=2)return end*(Mate-ply);
        if(attacked(s,s.king(-s.t),s.t))for(auto m:moves)if(type(s.b[m.to])==6){if(bestMove)*bestMove=m;return s.t*(Mate-ply-1);}
        // Complete the turn before applying a horizon cutoff or stand-pat evaluation.
        bool unfinished=s.n&&turn(s.n-1)==s.t;
        if(depth<=0&&!unfinished){if(extension<=0)return evaluation(s);moves.erase(std::remove_if(moves.begin(),moves.end(),[&](Move m){return s.b[m.to]=='.'&&!m.promo&&m.flag!=Move::EnPassant;}),moves.end());if(moves.empty())return evaluation(s);}
        int best=s.t==1?-Infinity:Infinity;
        if(depth<=0&&!unfinished){best=evaluation(s);if(s.t==1)alpha=std::max(alpha,best);else beta=std::min(beta,best);if(alpha>=beta)return best;}
        std::stable_sort(moves.begin(),moves.end(),[&](Move a,Move b){return ordering(s,a)>ordering(s,b);});
        for(auto m:moves){int v=visit(apply(s,m),depth-1,alpha,beta,ply+1,extension-(depth<=0));if(aborted)return 0;if(bestMove&&(!bestMove->has_value()||(s.t==1?v>best:v<best)))*bestMove=m;if(s.t==1){best=std::max(best,v);alpha=std::max(alpha,best);}else{best=std::min(best,v);beta=std::min(beta,best);}if(alpha>=beta)break;}return best;
    }
};
struct Ranked {
    Move m;
    int score;
    double noise;
    std::optional<Move> followup;
};
using Plan = std::vector<Move>;
void sortRanked(std::vector<Ranked>& ranked){
    auto score=[](const Ranked& r){return r.score+(std::abs(r.score)>Mate/2?0:r.noise);};
    std::stable_sort(ranked.begin(),ranked.end(),[&](const Ranked& x,const Ranked& y){return score(x)>score(y);});
}
std::vector<Ranked> rankMoves(const State& s,const std::vector<Move>& moves,double noise,std::mt19937_64& rng){
    std::uniform_real_distribution<double> unit(0,1);
    std::vector<Ranked> ranked;
    for(auto m:moves){
        auto r=apply(s,m);auto next=legal(r);int end=outcome(r,next);
        int score=end==2?evaluation(r):end*(Mate-1);
        if(end==2)for(auto x:next)if(type(r.b[x.to])==6){score=r.t*(Mate-2);break;}
        ranked.push_back({m,s.t*score,(unit(rng)*2-1)*noise,std::nullopt});
    }
    sortRanked(ranked);return ranked;
}
Plan completePlan(const State& s,Move first,std::optional<Move> followup,double noise,bool random,std::mt19937_64& rng){
    Plan plan{first};auto next=apply(s,first);
    if(next.t!=s.t)return plan;
    auto moves=legal(next);if(outcome(next,moves)!=2)return plan;
    if(followup)plan.push_back(*followup);
    else if(random)plan.push_back(moves[rng()%moves.size()]);
    else plan.push_back(rankMoves(next,moves,noise,rng).front().m);
    return plan;
}
Plan chooseTurn(const State& s,uint64_t budget,int depth,double noise,double blunder,uint64_t seed){
    auto moves=legal(s);if(outcome(s,moves)!=2)return {};
    std::mt19937_64 rng(seed);std::uniform_real_distribution<double> unit(0,1);
    if(unit(rng)<blunder)return completePlan(s,moves[rng()%moves.size()],std::nullopt,noise,true,rng);
    auto ranked=rankMoves(s,moves,noise,rng);
    const bool doubleTurn=turn(s.n+1)==s.t;
    Search search;search.budget=budget;
    const int firstDepth=doubleTurn?2:1;
    for(int d=firstDepth;d<=std::max(firstDepth,depth);++d){
        auto fresh=ranked;
        for(auto& x:fresh){
            x.followup.reset();auto next=apply(s,x.m);
            x.score=s.t*search.visit(next,d-1,-Infinity,Infinity,1,2,doubleTurn?&x.followup:nullptr);
            if(search.aborted)break;
        }
        if(search.aborted)break;
        sortRanked(fresh);ranked=std::move(fresh);
        if(ranked.front().score>Mate/2)break;
    }
    // If the node budget could not complete an iteration, finish a legal heuristic
    // plan now, before the caller executes its first move. Never search again mid-turn.
    return completePlan(s,ranked.front().m,ranked.front().followup,noise,false,rng);
}
// Compact line protocol; JS adapter handles JSON and 0x88 conversion.
void writeState(const State& s){std::string b(128,'.');for(int i=0;i<64;++i)b[x88(i)]=s.b[i];std::cout<<b<<' '<<s.t<<' '<<s.n<<' '<<s.c<<' '<<s.half<<' '<<s.ep.size();for(int e:s.ep)std::cout<<' '<<x88(e);std::cout<<' '<<s.history.size();for(auto& key:s.history)std::cout<<' '<<key;}
bool readState(std::istream& in,State& s){std::string b;size_t count;if(!(in>>b>>s.t>>s.n>>s.c>>s.half>>count)||b.size()!=128||s.t!=turn(s.n)||count>16)return false;for(int i=0;i<64;++i)s.put(i,b[x88(i)]);for(size_t i=0;i<count;++i){int e;if(!(in>>e)||e<0||e>=128||(e&0x88))return false;s.ep.push_back(index(e));}if(!(in>>count)||count>256)return false;for(size_t i=0;i<count;++i){std::string key;if(!(in>>key))return false;s.history.push_back(key);}return true;}
} // namespace
int run(){pieceMap.init();variants.init();PSQT::init(variants.find("chess")->second);Bitboards::init();std::string line;while(std::getline(std::cin,line)){std::istringstream in(line);std::string op;State s;if(!(in>>op)||!readState(in,s)){std::cout<<"error bad-state\n"<<std::flush;continue;}if(op=="choose"||op=="choose-turn"){uint64_t nodes,seed;int depth;double noise,blunder;if(!(in>>nodes>>depth>>noise>>blunder>>seed)){std::cout<<"error bad-profile\n"<<std::flush;continue;}auto plan=chooseTurn(s,nodes,depth,noise,blunder,seed);if(op=="choose"){std::cout<<"move "<<(plan.empty()?"-":uci(plan.front()))<<'\n';}else{std::cout<<"turn";for(auto m:plan)std::cout<<' '<<uci(m);std::cout<<'\n';}}else if(op=="inspect"){auto moves=legal(s);int end=outcome(s,moves);std::cout<<"position "<<end<<' '<<(end==2?moves.size():0)<<'\n';if(end==2)for(auto m:moves){std::cout<<uci(m)<<' ';writeState(apply(s,m));std::cout<<'\n';}}else std::cout<<"error unknown-op\n";std::cout<<std::flush;}variants.clear_all();pieceMap.clear_all();return 0;}
} // namespace Stockfish::ThueMorse
