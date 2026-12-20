# Host build of the board logic. Needs g++ (C++17).
CORE := ../lib/core
SRC := $(wildcard $(CORE)/*.cpp) test_core.cpp

test_core: $(SRC) $(wildcard $(CORE)/*.h)
	$(CXX) -std=c++17 -O2 -Wall -Wextra -I$(CORE) $(SRC) -o $@

run: test_core
	./test_core

.PHONY: run
.DEFAULT_GOAL := run
