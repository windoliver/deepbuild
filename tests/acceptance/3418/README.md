# #3418 acceptance tests

Identical to the first draft except that the lane file was dropped: the guard refuses a `lane.json` whose `alone` is false, because a suite that runs with the others has no lane file.
