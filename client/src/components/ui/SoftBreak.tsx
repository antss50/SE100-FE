import { Fragment } from 'react'

/** Cho phép chuỗi dài không có dấu cách (email, mã hành động) xuống dòng ngay sau `_ @ . /`. */
export function SoftBreak({ text }: { text: string }) {
  return text.split(/(?<=[_@./])/).map((part, i) => (
    <Fragment key={i}>
      {i > 0 && <wbr />}
      {part}
    </Fragment>
  ))
}
