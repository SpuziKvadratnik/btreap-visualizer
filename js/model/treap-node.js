export class TreapNode {
    constructor(key, priority) {
        this.key = key;
        this.priority = priority;
        this.parent = null;
        this.left = null;
        this.right = null;
        this.size = [0, 1];
        this.leader = null;
        this.btreapLocation = null;
        this.leftBtreapChild = null;
        this.rightBtreapChild = null;
    }
}
