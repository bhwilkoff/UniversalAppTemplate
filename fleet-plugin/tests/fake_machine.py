"""A made-up machine for leftovers.py: its processes, its clock, and a list of the signals it was
sent. It has no way to signal anything real, and its process numbers are higher than any system
gives out, so a test cannot reach a program on the computer it runs on, whatever rule is broken."""
import os
import signal
import time


class FakeMachine:
    def __init__(self, mac=True):
        self.mac = mac
        self.now = float(int(time.time()))
        self.procs, self.jobs, self.sent, self.helpers, self.later = {}, set(), [], [], []
        self.on_send = lambda pid, sig: None
        self.last = 900_000_000

    def number(self):
        self.last += 1
        return self.last

    def add(self, line, parent=1, group=None, tty="??", marks="", hidden=False, start=None, pid=None, stubborn=False):
        """`marks` is what its environment holds; `hidden` is an environment nobody can read."""
        pid = pid or self.number()
        self.procs[pid] = {"line": line, "parent": parent, "group": group or pid, "tty": tty, "env": f" HOME=/Users/x{marks}",
                           "hidden": hidden, "start": self.now if start is None else start, "stubborn": stubborn}
        return pid

    # What leftovers.py asks of a machine (scripts/machine.py).

    def ps(self, columns, *flags):
        if "-E" in flags:
            return [f"{pid:>9} {p['line']}{'' if p['hidden'] else p['env']}" for pid, p in self.procs.items()]
        return [f"{pid:>9} {p['parent']} {p['group']} {os.getuid()} {p['tty']} "
                f"{time.strftime('%a %b %d %H:%M:%S %Y', time.gmtime(p['start']))} {p['line']}" for pid, p in self.procs.items()]

    def environ(self, pid):
        p = self.procs.get(pid)
        return None if p is None or p["hidden"] else p["env"] + " "

    def launchd(self):
        return self.jobs

    def alive(self, pid):
        return pid in self.procs

    def send(self, pid, sig):
        self.sent.append((pid, sig))
        if pid in self.procs and (sig == signal.SIGKILL or not self.procs[pid]["stubborn"]):
            del self.procs[pid]
        self.on_send(pid, sig)

    def helper(self, args):
        self.helpers.append(args)

    def clock(self):
        return self.now

    def sleep(self, seconds):
        self.now += seconds
        for due in [d for d in self.later if d[0] <= self.now]:
            self.later.remove(due)
            due[1]()
