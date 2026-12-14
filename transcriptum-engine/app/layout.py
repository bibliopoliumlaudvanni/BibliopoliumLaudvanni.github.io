from typing import Any


def detect_column_regions(
    blocks: list[dict[str, Any]],
    page_width: float,
    max_columns: int = 3,
) -> list[tuple[float, float]]:
    """Infer page columns from vertical whitespace between text blocks.

    Wide blocks (titles, headers and footers) are excluded from gutter detection.
    This is a geometric heuristic, not a semantic guarantee.
    """
    if page_width <= 0:
        return [(0.0, max(page_width, 0.0))]

    usable = []
    for block in blocks:
        bbox = block.get("bbox")
        if not bbox or len(bbox) < 4:
            continue
        x0, _, x1, _ = (float(value) for value in bbox[:4])
        x0 = max(0.0, min(page_width, x0))
        x1 = max(0.0, min(page_width, x1))
        if x1 > x0 and (x1 - x0) < page_width * 0.78:
            usable.append((x0, x1))

    if len(usable) < 2:
        return [(0.0, page_width)]

    bins = max(200, min(800, int(page_width * 1.2)))
    occupied = [False] * bins
    for x0, x1 in usable:
        start = max(0, min(bins - 1, int(x0 / page_width * bins)))
        end = max(start + 1, min(bins, int(x1 / page_width * bins) + 1))
        for index in range(start, end):
            occupied[index] = True

    min_gap_bins = max(3, int(bins * 0.012))
    gaps: list[tuple[int, int]] = []
    index = 0
    while index < bins:
        if occupied[index]:
            index += 1
            continue
        start = index
        while index < bins and not occupied[index]:
            index += 1
        end = index
        if end - start >= min_gap_bins:
            gaps.append((start, end))

    candidates = []
    for start, end in gaps:
        boundary = ((start + end) / 2) / bins * page_width
        left = any(x1 <= boundary for _, x1 in usable)
        right = any(x0 >= boundary for x0, _ in usable)
        if left and right:
            candidates.append((end - start, boundary))

    # Keep the widest gutters, then restore left-to-right order.
    chosen = sorted(candidates, reverse=True)[: max(0, max_columns - 1)]
    boundaries = sorted(boundary for _, boundary in chosen)
    edges = [0.0] + boundaries + [page_width]
    return [(edges[i], edges[i + 1]) for i in range(len(edges) - 1)]


def assign_blocks_to_columns(
    blocks: list[dict[str, Any]],
    page_width: float,
) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    regions = detect_column_regions(blocks, page_width)
    columns: list[list[dict[str, Any]]] = [[] for _ in regions]
    spanning: list[dict[str, Any]] = []

    for original in blocks:
        block = dict(original)
        bbox = block.get("bbox")
        if not bbox or len(bbox) < 4:
            block["column_index"] = None
            spanning.append(block)
            continue

        x0, y0, x1, y1 = (float(value) for value in bbox[:4])
        width = max(0.0, x1 - x0)
        center = (x0 + x1) / 2
        if len(regions) == 1:
            column_index = 0
        elif width >= page_width * 0.78:
            column_index = None
        else:
            column_index = next(
                (
                    idx for idx, (left, right) in enumerate(regions)
                    if left <= center <= right
                ),
                None,
            )

        block["column_index"] = column_index
        block["y_top"] = y0
        block["x_left"] = x0
        if column_index is None:
            spanning.append(block)
        else:
            columns[column_index].append(block)

    for column in columns:
        column.sort(key=lambda item: (item.get("y_top", 0), item.get("x_left", 0)))

    column_data = [
        {
            "index": index,
            "x_range": [round(left, 2), round(right, 2)],
            "blocks": column,
            "text": "\n".join(item.get("text", "") for item in column),
        }
        for index, ((left, right), column) in enumerate(zip(regions, columns), start=1)
    ]
    return column_data, spanning
