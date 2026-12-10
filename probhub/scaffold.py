"""Compilable problem scaffolding for `probhub new`.

The scaffold is a small but fully working A+B example problem: it lints
clean and passes `probhub judge` out of the box, and demonstrates the
expectation matrix (a statement-level wrong solution killed by samples
and an implementation-level wrong solution killed by a targeted
`overflow` data group). Authors replace the example logic while keeping
the structure.
"""

JUDGE_TYPES = ("standard", "custom", "interactive", "multi-pass", "multi-pass-interactive")

_STATEMENT = """# {name}

> 本题面由脚手架生成，是一道可直接评测的 A+B 示例；请在保留结构的前提下替换为正式内容。范围与样例写法守则见 SKILL.md 第 5 节。

## 题目描述

给定两个整数 $a$ 和 $b$，求它们的和。

## 输入格式

输入一行两个整数 $a,b$（$-2\\times 10^9 \\le a,b \\le 2\\times 10^9$），以单个空格分隔。

## 输出格式

输出一行一个整数，表示 $a+b$。
"""

_VALIDATOR = """#include "testlib.h"

// 脚手架示例：与题面同步维护每个量的范围、字符集与格式检查。
int main(int argc, char* argv[]) {
    registerValidation(argc, argv);

    inf.readLong(-2000000000LL, 2000000000LL, "a");
    inf.readSpace();
    inf.readLong(-2000000000LL, 2000000000LL, "b");
    inf.readEoln();
    inf.readEof();
    return 0;
}
"""

_STD_BATCH = """#include <iostream>

int main() {
    std::ios::sync_with_stdio(false);
    std::cin.tie(nullptr);
    long long a, b;
    std::cin >> a >> b;
    std::cout << a + b << "\\n";
    return 0;
}
"""

_STD2_BATCH = """#include <cstdint>
#include <cstring>
#include <iostream>

// 与 std.cpp 的直接算术相加不同：用二进制异或与进位迭代独立实现加法。
long long bitwise_add(long long a, long long b) {
    std::uint64_t x, y;
    std::memcpy(&x, &a, sizeof(x));
    std::memcpy(&y, &b, sizeof(y));
    while (y != 0) {
        std::uint64_t carry = (x & y) << 1;
        x ^= y;
        y = carry;
    }
    long long result;
    std::memcpy(&result, &x, sizeof(result));
    return result;
}

int main() {
    std::ios::sync_with_stdio(false);
    std::cin.tie(nullptr);
    long long a, b;
    std::cin >> a >> b;
    std::cout << bitwise_add(a, b) << "\\n";
    return 0;
}
"""

_BRUTE_BATCH = """#include <iostream>

// 朴素但绝对正确的实现槽位。实现真实暴力后，把它登记进 probhub.yaml 的
// solutions.brute，并准备能让它 TLE/MLE/OLE 的 brute-killer 数据组；
// 未登记时 judge 不会运行它。
int main() {
    std::ios::sync_with_stdio(false);
    std::cin.tie(nullptr);
    long long a, b;
    std::cin >> a >> b;
    std::cout << a + b << "\\n";
    return 0;
}
"""

_WRONG_BATCH = """#include <iostream>

// 思路层示例错解：把加法写成了减法，会被样例直接击杀。
// 正式出题时按 references/mistake-taxonomy.md 三层枚举替换为真实错解。
int main() {
    long long a, b;
    std::cin >> a >> b;
    std::cout << a - b << "\\n";
    return 0;
}
"""

_WRONG2_BATCH = """#include <iostream>

// 实现层示例错解：结果被收窄进 int，在 overflow 定向数据组上溢出，
// 由 probhub.yaml 的 data.groups 指认击杀（见 secret/overflow01）。
int main() {
    long long a, b;
    std::cin >> a >> b;
    int sum = static_cast<int>(a + b);
    std::cout << sum << "\\n";
    return 0;
}
"""

_STD_INTERACTIVE = """#include <iostream>

int main() {
    long long a, b;
    std::cin >> a >> b;
    std::cout << a + b << std::endl;  // 交互题每次输出后必须刷新
    return 0;
}
"""

_STD2_INTERACTIVE = """#include <cstdint>
#include <cstring>
#include <iostream>

// 与 std.cpp 的直接算术相加不同：用二进制异或与进位迭代独立实现加法。
long long bitwise_add(long long a, long long b) {
    std::uint64_t x, y;
    std::memcpy(&x, &a, sizeof(x));
    std::memcpy(&y, &b, sizeof(y));
    while (y != 0) {
        std::uint64_t carry = (x & y) << 1;
        x ^= y;
        y = carry;
    }
    long long result;
    std::memcpy(&result, &x, sizeof(result));
    return result;
}

int main() {
    long long a, b;
    std::cin >> a >> b;
    std::cout << bitwise_add(a, b) << std::endl;
    return 0;
}
"""

_BRUTE_INTERACTIVE = """#include <iostream>

// 朴素实现槽位；登记与击杀要求同批处理模式。交互题也支持单解自检或双解/对拍 stress。
int main() {
    long long a, b;
    std::cin >> a >> b;
    std::cout << a + b << std::endl;
    return 0;
}
"""

_WRONG_INTERACTIVE = """#include <iostream>

// 思路层示例错解：把加法写成了减法。
int main() {
    long long a, b;
    std::cin >> a >> b;
    std::cout << a - b << std::endl;
    return 0;
}
"""

_WRONG2_INTERACTIVE = """#include <iostream>

// 实现层示例错解：结果被收窄进 int，被 overflow 定向数据组击杀。
int main() {
    long long a, b;
    std::cin >> a >> b;
    int sum = static_cast<int>(a + b);
    std::cout << sum << std::endl;
    return 0;
}
"""

_INMAKER = """#include "testlib.h"
#include <iostream>

// 数据生成器骨架：inmaker <type> <seed>，把单个测试点写到 stdout。
// type 用于区分数据档位（边界 / 随机 / 极限 / 定向卡错解），
// 数量与配比纪律见 references/mistake-taxonomy.md。
int main(int argc, char* argv[]) {
    registerGen(argc, argv, 1);
    long long limit = 2000000000LL;
    long long a = rnd.next(-limit, limit);
    long long b = rnd.next(-limit, limit);
    std::cout << a << ' ' << b << std::endl;
    return 0;
}
"""

_CHECKER = """#include "testlib.h"

// Checker 骨架：先验证选手输出合法，再判定是否正确；ouf 与 ans 都读到 EOF。
// 多解题先验"是一个合法解"，再验"满足目标"；写法守则见 references/checker-interactor.md。
int main(int argc, char* argv[]) {
    registerTestlibCmd(argc, argv);

    long long expected = ans.readLong();
    long long actual = ouf.readLong();
    if (!ouf.seekEof())
        quitf(_wa, "extra output");
    if (!ans.seekEof())
        quitf(_fail, "answer file has extra content");
    if (actual != expected)
        quitf(_wa, "expected %lld, found %lld", expected, actual);
    quitf(_ok, "accepted");
}
"""

_INTERACTOR = """#include "testlib.h"
#include <iostream>

// Interactor 骨架：把输入发给选手，读回并判定；每次输出后必须刷新。
// 命令字、参数范围、查询上限与终止规则必须与题面逐项一致，
// 写法守则见 references/checker-interactor.md。
int main(int argc, char* argv[]) {
    registerInteraction(argc, argv);

    long long a = inf.readLong();
    long long b = inf.readLong();
    std::cout << a << ' ' << b << std::endl;

    long long response = ouf.readLong();
    if (response != a + b)
        quitf(_wa, "expected %lld, found %lld", a + b, response);
    quitf(_ok, "correct sum");
}
"""

_DATA_FILES = {
    "data/sample/1.in": "1 2\n",
    "data/sample/1.ans": "3\n",
    "data/secret/random01.in": "-3 8\n",
    "data/secret/random01.ans": "5\n",
    "data/secret/overflow01.in": "2000000000 2000000000\n",
    "data/secret/overflow01.ans": "4000000000\n",
}


_MULTI_PASS_STATEMENT = """# {name}

## 题目描述

这是两轮通信题。每轮重新启动同一份程序。第一轮知道两个整数 $a,b$，可以把一个有符号 64 位整数传给第二轮。第二轮只收到这个整数，必须还原原来的 $a+b$。

## 输入格式

第一轮输入一行 $a,b$，两者都在 $[-2\\times 10^9,2\\times 10^9]$ 内。第二轮第一行是 second，第二行是第一轮输出的整数。

## 输出格式

第一轮输出一个有符号 64 位整数。第二轮输出一行 $a+b$，然后退出。

## 提示

下方样例展示第一轮数据与最终答案。对样例输入 1 2，若第一轮输出 3，第二轮程序会读到两行：second 和 3。
"""

_MULTI_PASS_INTERACTIVE_STATEMENT = """# {name}

## 题目描述

这是两轮交互通信题。每轮都重新启动同一份程序。第一轮知道 $a,b$，可以给第二轮传一个有符号 64 位整数 $h$。第二轮要交互求出原来的 $a+b$。

## 输入格式

每轮先读取一行阶段名。第一轮为 first，下一行是两个整数 $a,b$，范围均为 $[-2\\times 10^9,2\\times 10^9]$。第二轮为 second，下一行是第一轮传来的 $h$。

## 输出格式

第一轮输出一行 $h$，刷新输出后退出。第二轮最多可查询 10 次：输出一行 ? y（$y$ 是有符号 64 位整数），刷新后读取一个整数。若 $a+b$ 小于、等于、大于 $y$，依次返回 0、1、2。完成时输出一行 ! x，其中 $x=a+b$，刷新后立即退出，这不占查询次数。读到 -1 或 EOF 时立即退出，不再输出。

## 提示

下方样例展示原始数据与最终答案。例如原始数据为 1 2，第一轮可传 3；第二轮收到 second 和 3 后，可直接发送 ! 3。
"""

_STD_MULTI_PASS = r"""#include <iostream>
#include <string>

int main() {
    std::ios::sync_with_stdio(false);
    std::cin.tie(nullptr);
    std::string tok;
    if (!(std::cin >> tok)) return 0;
    if (tok == "second") {
        long long h;
        std::cin >> h;
        std::cout << h << "\n";
    } else {
        long long a = std::stoll(tok), b;
        std::cin >> b;
        std::cout << (a + b) << "\n";
    }
    return 0;
}
"""

_STD2_MULTI_PASS = r"""#include <cstdint>
#include <cstring>
#include <iostream>
#include <string>

long long bitwise_add(long long a, long long b) {
    std::uint64_t x, y;
    std::memcpy(&x, &a, sizeof(x));
    std::memcpy(&y, &b, sizeof(y));
    while (y != 0) {
        std::uint64_t carry = (x & y) << 1;
        x ^= y;
        y = carry;
    }
    long long result;
    std::memcpy(&result, &x, sizeof(result));
    return result;
}

int main() {
    std::ios::sync_with_stdio(false);
    std::cin.tie(nullptr);
    std::string tok;
    if (!(std::cin >> tok)) return 0;
    if (tok == "second") {
        long long h;
        std::cin >> h;
        std::cout << h << "\n";
    } else {
        long long a = std::stoll(tok), b;
        std::cin >> b;
        std::cout << bitwise_add(a, b) << "\n";
    }
    return 0;
}
"""

_WRONG_MULTI_PASS = r"""#include <iostream>
#include <string>

int main() {
    std::string tok;
    if (!(std::cin >> tok)) return 0;
    if (tok == "second") {
        long long h;
        std::cin >> h;
        std::cout << h << "\n";
    } else {
        long long a = std::stoll(tok), b;
        std::cin >> b;
        std::cout << (a - b) << "\n";
    }
    return 0;
}
"""

_WRONG2_MULTI_PASS = r"""#include <iostream>
#include <string>

int main() {
    std::string tok;
    if (!(std::cin >> tok)) return 0;
    if (tok == "second") {
        long long h;
        std::cin >> h;
        std::cout << h << "\n";
    } else {
        long long a = std::stoll(tok), b;
        std::cin >> b;
        int sum = static_cast<int>(a + b);
        std::cout << sum << "\n";
    }
    return 0;
}
"""

_OUTPUT_VALIDATOR_MULTI_PASS = r"""#include <cstdlib>
#include <fstream>
#include <iostream>
#include <string>

// ICPC / DOMjudge Multi-Pass Output Validator 示例（退出码 42=AC/继续，43=WA）。
static const int EXIT_AC = 42;
static const int EXIT_WA = 43;

int main(int argc, char* argv[]) {
    if (argc < 4) return 1;
    std::string passInPath = argv[1];
    std::string feedbackDir = argv[3];
    if (!feedbackDir.empty() && feedbackDir.back() != '/' && feedbackDir.back() != '\\') {
        feedbackDir.push_back('/');
    }
    std::string statePath = feedbackDir + "state.txt";
    std::ifstream stateIn(statePath);
    if (!stateIn.good()) {
        std::ifstream fin(passInPath);
        long long a, b, h;
        if (!(fin >> a >> b)) return 1;
        if (!(std::cin >> h)) {
            std::ofstream(feedbackDir + "judgemessage.txt") << "Pass 1: missing output\n";
            return EXIT_WA;
        }
        std::ofstream(statePath) << a << " " << b << "\n";
        std::ofstream(feedbackDir + "nextpass.in") << "second\n" << h << "\n";
        return EXIT_AC;
    }
    long long a, b, ans;
    if (!(stateIn >> a >> b)) return 1;
    if (!(std::cin >> ans)) {
        std::ofstream(feedbackDir + "judgemessage.txt") << "Pass 2: missing output\n";
        return EXIT_WA;
    }
    if (ans != a + b) {
        std::ofstream(feedbackDir + "judgemessage.txt")
            << "Pass 2: expected " << (a + b) << ", got " << ans << "\n";
        return EXIT_WA;
    }
    return EXIT_AC;
}
"""

_STD_MULTI_PASS_INTERACTIVE = r"""#include <iostream>
#include <string>

int main() {
    std::ios::sync_with_stdio(false);
    std::cin.tie(nullptr);
    std::string phase;
    if (!(std::cin >> phase)) return 0;
    if (phase == "first") {
        long long a, b;
        std::cin >> a >> b;
        std::cout << (a + b) << std::endl;
    } else {
        long long h;
        std::cin >> h;
        std::cout << "? " << h << std::endl;
        int cmp;
        if (!(std::cin >> cmp) || cmp == -1) return 0;
        std::cout << "! " << h << std::endl;
    }
    return 0;
}
"""

_STD2_MULTI_PASS_INTERACTIVE = r"""#include <cstdint>
#include <cstring>
#include <iostream>
#include <string>

long long bitwise_add(long long a, long long b) {
    std::uint64_t x, y;
    std::memcpy(&x, &a, sizeof(x));
    std::memcpy(&y, &b, sizeof(y));
    while (y != 0) {
        std::uint64_t carry = (x & y) << 1;
        x ^= y;
        y = carry;
    }
    long long result;
    std::memcpy(&result, &x, sizeof(result));
    return result;
}

int main() {
    std::ios::sync_with_stdio(false);
    std::cin.tie(nullptr);
    std::string phase;
    if (!(std::cin >> phase)) return 0;
    if (phase == "first") {
        long long a, b;
        std::cin >> a >> b;
        std::cout << bitwise_add(a, b) << std::endl;
    } else {
        long long h;
        std::cin >> h;
        std::cout << "? " << h << std::endl;
        int cmp;
        if (!(std::cin >> cmp) || cmp == -1) return 0;
        std::cout << "! " << h << std::endl;
    }
    return 0;
}
"""

_WRONG_MULTI_PASS_INTERACTIVE = r"""#include <iostream>
#include <string>

int main() {
    std::string phase;
    if (!(std::cin >> phase)) return 0;
    if (phase == "first") {
        long long a, b;
        std::cin >> a >> b;
        std::cout << (a - b) << std::endl;
    } else {
        long long h;
        std::cin >> h;
        std::cout << "! " << h << std::endl;
    }
    return 0;
}
"""

_WRONG2_MULTI_PASS_INTERACTIVE = r"""#include <iostream>
#include <string>

int main() {
    std::string phase;
    if (!(std::cin >> phase)) return 0;
    if (phase == "first") {
        long long a, b;
        std::cin >> a >> b;
        int sum = static_cast<int>(a + b);
        std::cout << sum << std::endl;
    } else {
        long long h;
        std::cin >> h;
        std::cout << "! " << h << std::endl;
    }
    return 0;
}
"""

_OUTPUT_VALIDATOR_MULTI_PASS_INTERACTIVE = r"""#include <cstdlib>
#include <fstream>
#include <iostream>
#include <string>

// ICPC / DOMjudge Multi-Pass + Interactive Output Validator 示例（退出码 42=AC/继续，43=WA）。
static const int EXIT_AC = 42;
static const int EXIT_WA = 43;

int main(int argc, char* argv[]) {
    std::ios::sync_with_stdio(false);
    std::cin.tie(nullptr);
    if (argc < 4) return 1;
    std::string passInPath = argv[1];
    std::string feedbackDir = argv[3];
    if (!feedbackDir.empty() && feedbackDir.back() != '/' && feedbackDir.back() != '\\') {
        feedbackDir.push_back('/');
    }
    std::string statePath = feedbackDir + "state.txt";
    std::ifstream stateIn(statePath);
    if (!stateIn.good()) {
        std::ifstream fin(passInPath);
        long long a, b, h;
        if (!(fin >> a >> b)) return 1;
        std::cout << "first\n" << a << " " << b << "\n" << std::flush;
        if (!(std::cin >> h)) {
            std::ofstream(feedbackDir + "judgemessage.txt") << "Pass 1: missing hint\n";
            return EXIT_WA;
        }
        std::ofstream(statePath) << a << " " << b << " " << h << "\n";
        std::ofstream(feedbackDir + "nextpass.in") << h << "\n";
        return EXIT_AC;
    }
    long long a, b, h;
    if (!(stateIn >> a >> b >> h)) return 1;
    long long target = a + b;
    std::cout << "second\n" << h << "\n" << std::flush;
    int queries = 0;
    std::string op;
    while (std::cin >> op) {
        if (op == "?") {
            long long y;
            if (!(std::cin >> y) || ++queries > 10) {
                std::cout << -1 << "\n" << std::flush;
                std::ofstream(feedbackDir + "judgemessage.txt") << "Pass 2: invalid or excess query\n";
                return EXIT_WA;
            }
            int cmp = (target < y) ? 0 : (target == y ? 1 : 2);
            std::cout << cmp << "\n" << std::flush;
        } else if (op == "!") {
            long long ans;
            if (!(std::cin >> ans) || ans != target) {
                std::ofstream(feedbackDir + "judgemessage.txt") << "Pass 2: wrong final answer\n";
                return EXIT_WA;
            }
            return EXIT_AC;
        } else {
            std::cout << -1 << "\n" << std::flush;
            std::ofstream(feedbackDir + "judgemessage.txt") << "Pass 2: unknown command\n";
            return EXIT_WA;
        }
    }
    std::ofstream(feedbackDir + "judgemessage.txt") << "Pass 2: unexpected EOF\n";
    return EXIT_WA;
}
"""

def scaffold_files(name, judge_type):
    """Return {relative_path: content} for a new problem directory."""
    if judge_type not in JUDGE_TYPES:
        raise ValueError(f"unsupported judge type: {judge_type}")
    interactive = judge_type == "interactive"
    multi_pass = judge_type == "multi-pass"
    multi_pass_interactive = judge_type == "multi-pass-interactive"
    if multi_pass_interactive:
        statement = _MULTI_PASS_INTERACTIVE_STATEMENT
        std_src = _STD_MULTI_PASS_INTERACTIVE
        std2_src = _STD2_MULTI_PASS_INTERACTIVE
        brute_src = _STD_MULTI_PASS_INTERACTIVE
        wrong_src = _WRONG_MULTI_PASS_INTERACTIVE
        wrong2_src = _WRONG2_MULTI_PASS_INTERACTIVE
    elif multi_pass:
        statement = _MULTI_PASS_STATEMENT
        std_src = _STD_MULTI_PASS
        std2_src = _STD2_MULTI_PASS
        brute_src = _STD_MULTI_PASS
        wrong_src = _WRONG_MULTI_PASS
        wrong2_src = _WRONG2_MULTI_PASS
    elif interactive:
        statement = _STATEMENT
        std_src = _STD_INTERACTIVE
        std2_src = _STD2_INTERACTIVE
        brute_src = _BRUTE_INTERACTIVE
        wrong_src = _WRONG_INTERACTIVE
        wrong2_src = _WRONG2_INTERACTIVE
    else:
        statement = _STATEMENT
        std_src = _STD_BATCH
        std2_src = _STD2_BATCH
        brute_src = _BRUTE_BATCH
        wrong_src = _WRONG_BATCH
        wrong2_src = _WRONG2_BATCH
    files = {
        "problem.md": statement.format(name=name),
        "code/validator.cpp": _VALIDATOR,
        "code/std.cpp": std_src,
        "code/std2.cpp": std2_src,
        "code/brute.cpp": brute_src,
        "code/wrong.cpp": wrong_src,
        "code/wrong2.cpp": wrong2_src,
        "code/inmaker.cpp": _INMAKER,
    }
    if judge_type == "custom":
        files["code/checker.cpp"] = _CHECKER
    if interactive:
        files["code/interactor.cpp"] = _INTERACTOR
    if multi_pass:
        files["code/output_validator.cpp"] = _OUTPUT_VALIDATOR_MULTI_PASS
    if multi_pass_interactive:
        files["code/output_validator.cpp"] = _OUTPUT_VALIDATOR_MULTI_PASS_INTERACTIVE
    files.update(_DATA_FILES)
    return files


def scaffold_config(problem_id, name, judge_type):
    """Return the probhub.yaml payload matching scaffold_files."""
    if judge_type not in JUDGE_TYPES:
        raise ValueError(f"unsupported judge type: {judge_type}")
    is_mp = judge_type in {"multi-pass", "multi-pass-interactive"}
    canonical_type = "multi-pass" if is_mp else judge_type
    judge = {"type": canonical_type, "validator": "code/validator.cpp"}
    if judge_type == "custom":
        judge["checker"] = "code/checker.cpp"
    if judge_type == "interactive":
        judge["interactor"] = "code/interactor.cpp"
    if is_mp:
        judge["output_validator"] = "code/output_validator.cpp"
        judge["multi_pass"] = {
            "max_passes": 2,
            "interactive": judge_type == "multi-pass-interactive",
        }
    return {
        "schema_version": 1,
        "id": problem_id,
        "name": name,
        "display_name": name,
        "difficulty": None,
        "tags": [],
        "limits": {"time": 1, "memory": 256, "output": 64, "processes": 32},
        "statement": {"source": "problem.md"},
        "judge": judge,
        "solutions": {
            "accepted": [
                {"file": "code/std.cpp", "expected": {"status": "AC", "all": True}},
                {
                    "file": "code/std2.cpp",
                    "expected": {"status": "AC", "all": True},
                    "independence": {
                        "from": "code/std.cpp",
                        "basis": "key_implementation",
                        "note": "使用按位异或与进位迭代实现加法，不依赖 std.cpp 的直接算术相加。",
                    },
                },
            ],
            "brute": [],
            "wrong": [
                {"file": "code/wrong.cpp", "expected": {"status": "WA", "forbid": ["FAIL"]}},
                {
                    "file": "code/wrong2.cpp",
                    "expected": {"status": "WA", "groups": ["overflow"], "forbid": ["FAIL"]},
                },
            ],
        },
        "generators": ["code/inmaker.cpp"],
        "data": {
            "sample_dir": "data/sample",
            "secret_dir": "data/secret",
            "groups": [
                {
                    "name": "overflow",
                    "role": "wrong-solution-killer",
                    "patterns": ["secret/overflow*"],
                    "targets": ["code/wrong2.cpp"],
                },
            ],
            "recipes": (
                [
                    {"case": "random01", "manual": True},
                    {"case": "overflow01", "manual": True},
                ]
                if judge_type in {"interactive", "multi-pass", "multi-pass-interactive"}
                else [
                    {
                        "case": "random01",
                        "generator": "code/inmaker.cpp",
                        "args": ["random", "1"],
                    },
                    {"case": "overflow01", "manual": True},
                ]
            ),
        },
        "domjudge": {"include_pdf": True},
    }
